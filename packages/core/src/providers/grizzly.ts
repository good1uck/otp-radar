import {
  getCountryByGrizzlyId,
  isBlockedCountry,
  resolveCountry,
} from '../catalog/countries.js';
import { isBlockedDomesticService, resolveService } from '../catalog/services.js';
import { extractOtpCode } from '../otp-parser.js';
import {
  ProviderError,
  type ActivationResult,
  type ActivationStatus,
  type PriceQuote,
  type RequestNumberParams,
  type SMSProvider,
} from '../types.js';

export const DEFAULT_GRIZZLY_BASE_URL = 'https://api.grizzlysms.com/stubs/handler_api.php';
export const DEFAULT_PARTNER_REF_ID = 'juzhihao';

export interface GrizzlyProviderOptions {
  baseUrl?: string;
  defaultRefId?: string;
  fetchImpl?: typeof fetch;
  /** Exponential backoff delays for HTTP 429 / 5xx (defaults to [2000, 4000, 8000]) */
  retryDelaysMs?: number[];
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class GrizzlyProvider implements SMSProvider {
  readonly name = 'grizzly' as const;
  private readonly baseUrl: string;
  private readonly defaultRefId: string;
  private readonly fetchImpl: typeof fetch;
  private readonly retryDelaysMs: number[];
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(options: GrizzlyProviderOptions = {}) {
    this.baseUrl = options.baseUrl ?? DEFAULT_GRIZZLY_BASE_URL;
    this.defaultRefId = options.defaultRefId ?? DEFAULT_PARTNER_REF_ID;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.retryDelaysMs = options.retryDelaysMs ?? [2000, 4000, 8000];
    this.sleep = options.sleep ?? defaultSleep;
  }

  private async request(params: Record<string, string | undefined>): Promise<string> {
    const url = new URL(this.baseUrl);
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, value);
      }
    }

    let lastStatus = 0;
    for (let attempt = 0; attempt <= this.retryDelaysMs.length; attempt++) {
      let response: Response;
      try {
        response = await this.fetchImpl(url.toString(), {
          method: 'GET',
          headers: {
            Accept: 'application/json, text/plain;q=0.9',
            'User-Agent': 'OTP-Radar/0.1',
          },
        });
      } catch (err) {
        if (attempt < this.retryDelaysMs.length) {
          await this.sleep(this.retryDelaysMs[attempt]!);
          continue;
        }
        throw new ProviderError(
          'NETWORK_ERROR',
          `Network error contacting Grizzly SMS: ${err instanceof Error ? err.message : String(err)}`,
          this.name
        );
      }

      lastStatus = response.status;
      if (response.status === 429 || response.status >= 500) {
        if (attempt < this.retryDelaysMs.length) {
          await this.sleep(this.retryDelaysMs[attempt]!);
          continue;
        }
        throw new ProviderError(
          response.status === 429 ? 'RATE_LIMITED' : 'UPSTREAM_ERROR',
          `Grizzly SMS returned HTTP ${response.status} after ${this.retryDelaysMs.length} retries`,
          this.name,
          response.status
        );
      }

      const text = (await response.text()).trim();
      this.throwIfProtocolError(text, response.status);
      return text;
    }

    throw new ProviderError(
      'UPSTREAM_ERROR',
      `Grizzly SMS request exhausted retries (last HTTP ${lastStatus})`,
      this.name,
      lastStatus
    );
  }

  private throwIfProtocolError(text: string, statusCode?: number): void {
    const upper = text.toUpperCase();
    if (upper === 'NO_BALANCE' || upper === 'BAD_BALANCE') {
      throw new ProviderError(
        'NO_BALANCE',
        'Insufficient account balance on Grizzly SMS. Please top up before retrying.',
        this.name,
        statusCode
      );
    }
    if (upper === 'BAD_KEY' || upper === 'WRONG_API_KEY' || upper === 'INVALID_API_KEY') {
      throw new ProviderError(
        'BAD_KEY',
        'Invalid Grizzly SMS API key. Please verify your key in settings.',
        this.name,
        statusCode
      );
    }
    if (upper.startsWith('BANNED')) {
      throw new ProviderError(
        'BANNED',
        `Grizzly SMS account or key is temporarily banned: ${text}`,
        this.name,
        statusCode
      );
    }
    if (upper === 'NO_NUMBERS') {
      throw new ProviderError(
        'NO_NUMBERS',
        'No virtual numbers currently available for this service and country.',
        this.name,
        statusCode
      );
    }
    if (upper.startsWith('WRONG_MAX_PRICE') || upper === 'PRICE_EXCEEDED') {
      throw new ProviderError(
        'PRICE_EXCEEDED',
        `Current upstream price exceeds maxPrice constraint (${text}).`,
        this.name,
        statusCode
      );
    }
    if (upper === 'BAD_ACTION' || upper === 'BAD_SERVICE' || upper === 'WRONG_SERVICE') {
      throw new ProviderError(
        'INVALID_PARAMS',
        `Invalid Grizzly SMS request parameters: ${text}`,
        this.name,
        statusCode
      );
    }
  }

  async getBalance(apiKey: string): Promise<number> {
    if (!apiKey.trim()) {
      throw new ProviderError('BAD_KEY', 'API key is required.', this.name);
    }
    const text = await this.request({
      api_key: apiKey.trim(),
      action: 'getBalance',
    });

    const match = text.match(/^ACCESS_BALANCE:([0-9]+(?:\.[0-9]+)?)$/i);
    if (!match?.[1]) {
      throw new ProviderError(
        'UPSTREAM_ERROR',
        `Unexpected getBalance response from Grizzly SMS: ${text}`,
        this.name
      );
    }
    return Number.parseFloat(match[1]);
  }

  async getPrices(service: string, country?: string, apiKey?: string): Promise<PriceQuote[]> {
    if (isBlockedDomesticService(service)) {
      throw new ProviderError(
        'BLOCKED_REGION',
        'Domestic real-name services are not supported by OTP-Radar.',
        this.name
      );
    }

    const svcDef = resolveService(service);
    const providerServiceCode = svcDef ? svcDef.providerCodes.grizzly : service.trim().toLowerCase();
    const canonicalService = svcDef ? svcDef.slug : service.trim().toLowerCase();

    let grizzlyCountryId: string | undefined;
    if (country) {
      if (isBlockedCountry(country)) {
        throw new ProviderError(
          'BLOCKED_REGION',
          'This country/region is excluded by compliance policy.',
          this.name
        );
      }
      const countryDef = resolveCountry(country);
      grizzlyCountryId = countryDef ? countryDef.grizzlyId : country.trim();
    }

    const raw = await this.request({
      api_key: apiKey?.trim() || undefined,
      action: 'getPrices',
      service: providerServiceCode,
      country: grizzlyCountryId,
    });

    let parsed: Record<string, Record<string, { cost: number | string; count: number | string }>>;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ProviderError(
        'UPSTREAM_ERROR',
        `Failed to parse Grizzly SMS getPrices JSON response: ${raw.slice(0, 120)}`,
        this.name
      );
    }

    const quotes: PriceQuote[] = [];
    for (const [countryId, serviceMap] of Object.entries(parsed)) {
      if (isBlockedCountry(countryId)) continue;
      const countryDef = getCountryByGrizzlyId(countryId);
      if (!countryDef || !serviceMap || typeof serviceMap !== 'object') continue;

      const entry = serviceMap[providerServiceCode];
      if (!entry) continue;

      const priceUsd = Number(entry.cost);
      const stock = Number(entry.count);
      if (!Number.isFinite(priceUsd) || !Number.isFinite(stock) || stock <= 0) continue;

      quotes.push({
        provider: this.name,
        service: canonicalService,
        countryCode: countryDef.code,
        countryName: countryDef.name,
        providerCountryId: countryDef.grizzlyId,
        priceUsd: Math.round(priceUsd * 1000) / 1000,
        stock: Math.floor(stock),
      });
    }

    return quotes.sort((a, b) => a.priceUsd - b.priceUsd || b.stock - a.stock);
  }

  /**
   * Fetches all prices across supported catalog services in one upstream call (for Cron KV sync).
   */
  async getAllCatalogPrices(apiKey?: string): Promise<Record<string, PriceQuote[]>> {
    const raw = await this.request({
      api_key: apiKey?.trim() || undefined,
      action: 'getPrices',
    });

    let parsed: Record<string, Record<string, { cost: number | string; count: number | string }>>;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ProviderError(
        'UPSTREAM_ERROR',
        `Failed to parse full Grizzly SMS getPrices JSON response`,
        this.name
      );
    }

    const byProviderCode = new Map<string, PriceQuote[]>();
    for (const [countryId, serviceMap] of Object.entries(parsed)) {
      if (isBlockedCountry(countryId)) continue;
      const countryDef = getCountryByGrizzlyId(countryId);
      if (!countryDef || !serviceMap || typeof serviceMap !== 'object') continue;

      for (const [code, entry] of Object.entries(serviceMap)) {
        if (!entry) continue;
        const priceUsd = Number(entry.cost);
        const stock = Number(entry.count);
        if (!Number.isFinite(priceUsd) || !Number.isFinite(stock) || stock <= 0) continue;

        const list = byProviderCode.get(code) ?? [];
        list.push({
          provider: this.name,
          service: code,
          countryCode: countryDef.code,
          countryName: countryDef.name,
          providerCountryId: countryDef.grizzlyId,
          priceUsd: Math.round(priceUsd * 1000) / 1000,
          stock: Math.floor(stock),
        });
        byProviderCode.set(code, list);
      }
    }

    const result: Record<string, PriceQuote[]> = {};
    for (const [code, list] of byProviderCode.entries()) {
      result[code] = list.sort((a, b) => a.priceUsd - b.priceUsd || b.stock - a.stock);
    }
    return result;
  }

  async requestNumber(params: RequestNumberParams): Promise<ActivationResult> {
    if (!params.apiKey.trim()) {
      throw new ProviderError('BAD_KEY', 'API key is required.', this.name);
    }
    if (isBlockedDomesticService(params.service) || isBlockedCountry(params.country)) {
      throw new ProviderError(
        'BLOCKED_REGION',
        'Requested service or country is excluded by compliance policy.',
        this.name
      );
    }

    const svcDef = resolveService(params.service);
    const providerServiceCode = svcDef
      ? svcDef.providerCodes.grizzly
      : params.service.trim().toLowerCase();
    const canonicalService = svcDef ? svcDef.slug : params.service.trim().toLowerCase();

    const countryDef = resolveCountry(params.country);
    const grizzlyCountryId = countryDef ? countryDef.grizzlyId : params.country.trim();
    const effectiveRefId = params.refId?.trim() || this.defaultRefId;

    const text = await this.request({
      api_key: params.apiKey.trim(),
      action: 'getNumber',
      service: providerServiceCode,
      country: grizzlyCountryId,
      maxPrice: params.maxPrice !== undefined ? String(params.maxPrice) : undefined,
      ref_id: effectiveRefId,
    });

    // Format: ACCESS_NUMBER:<activation_id>:<phone_number>[:<cost>]
    const parts = text.split(':');
    if (parts[0] !== 'ACCESS_NUMBER' || !parts[1] || !parts[2]) {
      throw new ProviderError(
        'UPSTREAM_ERROR',
        `Unexpected getNumber response from Grizzly SMS: ${text}`,
        this.name
      );
    }

    const parsedCost = parts[3] ? Number.parseFloat(parts[3]) : 0;

    return {
      activationId: parts[1],
      phoneNumber: parts[2],
      provider: this.name,
      countryCode: countryDef?.code ?? params.country.toLowerCase(),
      countryName: countryDef?.name ?? params.country,
      service: canonicalService,
      cost: Number.isFinite(parsedCost) ? parsedCost : 0,
    };
  }

  async getStatus(apiKey: string, activationId: string): Promise<ActivationStatus> {
    if (!apiKey.trim()) {
      throw new ProviderError('BAD_KEY', 'API key is required.', this.name);
    }
    const text = await this.request({
      api_key: apiKey.trim(),
      action: 'getStatus',
      id: activationId.trim(),
    });

    if (text === 'STATUS_WAIT_CODE' || text === 'STATUS_WAIT_RESEND' || text === 'STATUS_WAIT_RETRY') {
      return { state: 'WAITING' };
    }
    if (text === 'STATUS_CANCEL') {
      return { state: 'CANCELED' };
    }
    if (text.startsWith('STATUS_OK:')) {
      const rawText = text.slice('STATUS_OK:'.length).trim();
      return {
        state: 'RECEIVED',
        rawText,
        code: extractOtpCode(rawText),
      };
    }

    throw new ProviderError(
      'UPSTREAM_ERROR',
      `Unexpected getStatus response from Grizzly SMS: ${text}`,
      this.name
    );
  }

  async setStatus(
    apiKey: string,
    activationId: string,
    action: 'COMPLETE' | 'CANCEL'
  ): Promise<void> {
    if (!apiKey.trim()) {
      throw new ProviderError('BAD_KEY', 'API key is required.', this.name);
    }
    const statusCode = action === 'COMPLETE' ? '6' : '8';
    await this.request({
      api_key: apiKey.trim(),
      action: 'setStatus',
      id: activationId.trim(),
      status: statusCode,
    });
  }
}
