import {
  DEFAULT_GRIZZLY_BASE_URL,
  DEFAULT_PARTNER_REF_ID,
  GrizzlyProvider,
  ProviderError,
  SERVICES,
  type PriceQuote,
  type PriceSnapshot,
} from '@otp-radar/core';
import { getInitialPriceSnapshot } from './snapshot';

const MAX_ACQUIRE_PER_MINUTE = 20;
const RATE_WINDOW_MS = 60_000;
const ipHits = new Map<string, number[]>();

export function getEnforcedRefId(): string {
  return (process.env.REF_ID || DEFAULT_PARTNER_REF_ID).trim();
}

export function getGrizzlyProvider(): GrizzlyProvider {
  return new GrizzlyProvider({
    baseUrl: process.env.GRIZZLY_BASE_URL || DEFAULT_GRIZZLY_BASE_URL,
    defaultRefId: getEnforcedRefId(),
  });
}

export function getClientIp(request: Request): string {
  return (
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    'unknown'
  );
}

export function checkIpRateLimit(request: Request): boolean {
  const ip = getClientIp(request);
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const prev = (ipHits.get(ip) ?? []).filter((t) => t > cutoff);
  if (prev.length >= MAX_ACQUIRE_PER_MINUTE) {
    ipHits.set(ip, prev);
    return false;
  }
  prev.push(now);
  ipHits.set(ip, prev);
  return true;
}

export function jsonResponse(
  payload: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function handleApiError(err: unknown): Response {
  if (err instanceof ProviderError) {
    const statusMap: Record<string, number> = {
      BAD_KEY: 401,
      NO_BALANCE: 402,
      BANNED: 403,
      BLOCKED_REGION: 403,
      NO_NUMBERS: 404,
      PRICE_EXCEEDED: 409,
      INVALID_PARAMS: 400,
      RATE_LIMITED: 429,
      UPSTREAM_ERROR: 502,
      NETWORK_ERROR: 502,
    };
    return jsonResponse(
      { error: err.code, message: err.message, provider: err.provider },
      statusMap[err.code] ?? 500
    );
  }
  return jsonResponse(
    {
      error: 'INTERNAL_ERROR',
      message: err instanceof Error ? err.message : 'Unexpected server error',
    },
    500
  );
}

/**
 * Fetches fresh live prices if GRIZZLY_CRON_API_KEY is configured on Vercel,
 * otherwise serves the bundled live-snapshot.json cleanly.
 * Combined with Edge CDN Cache-Control (s-maxage=900), this refreshes every 15 mins at $0 cost.
 */
export async function getFreshOrCachedSnapshot(): Promise<PriceSnapshot> {
  const cronKey = process.env.GRIZZLY_CRON_API_KEY?.trim();
  if (!cronKey) {
    return getInitialPriceSnapshot();
  }

  try {
    const provider = getGrizzlyProvider();
    const rawByCode = await provider.getAllCatalogPrices(cronKey);
    const quotesByService: Record<string, PriceQuote[]> = {};
    for (const svc of SERVICES) {
      const code = svc.providerCodes.grizzly;
      quotesByService[svc.slug] = (rawByCode[code] ?? []).map((q) => ({
        ...q,
        service: svc.slug,
      }));
    }
    return {
      updatedAt: new Date().toISOString(),
      source: 'live',
      providers: ['grizzly'],
      quotesByService,
    };
  } catch {
    return getInitialPriceSnapshot();
  }
}
