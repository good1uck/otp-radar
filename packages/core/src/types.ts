export type ProviderName = 'grizzly' | '5sim' | 'sms-activate';

export interface PriceQuote {
  provider: ProviderName;
  service: string;
  countryCode: string;
  countryName: string;
  providerCountryId?: string;
  priceUsd: number;
  stock: number;
  successRate?: number;
  avgLatencySec?: number;
  sampleCount?: number;
}

export interface ActivationResult {
  activationId: string;
  phoneNumber: string;
  provider: ProviderName;
  countryCode: string;
  countryName: string;
  service: string;
  cost: number;
}

export type ActivationState = 'WAITING' | 'RECEIVED' | 'CANCELED';

export interface ActivationStatus {
  state: ActivationState;
  rawText?: string;
  code?: string;
}

export interface RequestNumberParams {
  apiKey: string;
  service: string;
  country: string;
  maxPrice?: number;
  refId: string;
}

export interface SMSProvider {
  readonly name: ProviderName;
  getBalance(apiKey: string): Promise<number>;
  getPrices(service: string, country?: string, apiKey?: string): Promise<PriceQuote[]>;
  requestNumber(params: RequestNumberParams): Promise<ActivationResult>;
  getStatus(apiKey: string, activationId: string): Promise<ActivationStatus>;
  setStatus(
    apiKey: string,
    activationId: string,
    action: 'COMPLETE' | 'CANCEL'
  ): Promise<void>;
}

export type ProviderErrorCode =
  | 'NO_BALANCE'
  | 'BAD_KEY'
  | 'BANNED'
  | 'NO_NUMBERS'
  | 'PRICE_EXCEEDED'
  | 'RATE_LIMITED'
  | 'UPSTREAM_ERROR'
  | 'NETWORK_ERROR'
  | 'INVALID_PARAMS'
  | 'BLOCKED_REGION';

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly provider: ProviderName;
  readonly statusCode?: number;

  constructor(
    code: ProviderErrorCode,
    message: string,
    provider: ProviderName,
    statusCode?: number
  ) {
    super(message);
    this.name = 'ProviderError';
    this.code = code;
    this.provider = provider;
    this.statusCode = statusCode;
  }
}

export function isFatalProviderError(err: unknown): boolean {
  if (!(err instanceof ProviderError)) return false;
  return (
    err.code === 'NO_BALANCE' ||
    err.code === 'BAD_KEY' ||
    err.code === 'BANNED' ||
    err.code === 'INVALID_PARAMS' ||
    err.code === 'BLOCKED_REGION'
  );
}

/**
 * Strictly anonymous telemetry event (V1 moat).
 * Never collects API key, IP address, phone number, raw SMS text, or OTP code.
 */
export interface TelemetryEvent {
  provider: ProviderName;
  service: string;
  country: string;
  outcome: 'SUCCESS' | 'TIMEOUT' | 'CANCELED' | 'NO_NUMBERS';
  latency_sec: number;
  price_usd: number;
  ts: number;
}

export interface TelemetryAggregate {
  provider: ProviderName;
  service: string;
  country: string;
  successCount: number;
  timeoutCount: number;
  sampleCount: number;
  successRate: number;
  avgLatencySec: number;
}

export interface PriceSnapshot {
  updatedAt: string;
  source: 'live' | 'cached' | 'seed';
  providers: ProviderName[];
  quotesByService: Record<string, PriceQuote[]>;
}
