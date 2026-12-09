import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  DEFAULT_GRIZZLY_BASE_URL,
  DEFAULT_PARTNER_REF_ID,
  generateSeedPriceSnapshot,
  GrizzlyProvider,
  isBlockedCountry,
  isBlockedDomesticService,
  ProviderError,
  resolveService,
  SERVICES,
  type PriceQuote,
  type PriceSnapshot,
  type TelemetryAggregate,
  type TelemetryEvent,
} from '@otp-radar/core';

export interface WorkerEnv {
  PRICES_KV?: KVNamespace;
  TELEMETRY_DB?: D1Database;
  REF_ID?: string;
  GRIZZLY_BASE_URL?: string;
  GRIZZLY_CRON_API_KEY?: string;
  ALLOWED_ORIGINS?: string;
}

export const PRICES_KV_KEY = 'prices:snapshot:v1';
const MAX_ACQUIRE_PER_MINUTE = 20;
const RATE_WINDOW_MS = 60_000;

/**
 * In-memory per-isolate sliding window rate limiter (20 number requests / min / IP).
 * Prevents third-party abuse from burning upstream IP reputation.
 */
export class IpRateLimiter {
  private readonly hits = new Map<string, number[]>();

  check(ip: string, nowMs = Date.now()): { allowed: boolean; remaining: number } {
    const cutoff = nowMs - RATE_WINDOW_MS;
    const prev = (this.hits.get(ip) ?? []).filter((t) => t > cutoff);
    if (prev.length >= MAX_ACQUIRE_PER_MINUTE) {
      this.hits.set(ip, prev);
      return { allowed: false, remaining: 0 };
    }
    prev.push(nowMs);
    this.hits.set(ip, prev);
    return { allowed: true, remaining: MAX_ACQUIRE_PER_MINUTE - prev.length };
  }

  reset(): void {
    this.hits.clear();
  }
}

export function buildProvider(env: WorkerEnv): GrizzlyProvider {
  return new GrizzlyProvider({
    baseUrl: env.GRIZZLY_BASE_URL || DEFAULT_GRIZZLY_BASE_URL,
    defaultRefId: env.REF_ID || DEFAULT_PARTNER_REF_ID,
  });
}

/**
 * Cron Trigger job: fetches read-only Grizzly prices, normalizes them to the
 * 50-service compliance-filtered catalog, and writes a single JSON snapshot to KV.
 */
export async function syncPricesToKv(env: WorkerEnv): Promise<PriceSnapshot> {
  const provider = buildProvider(env);
  const rawByCode = await provider.getAllCatalogPrices(env.GRIZZLY_CRON_API_KEY);

  const quotesByService: Record<string, PriceQuote[]> = {};
  for (const svc of SERVICES) {
    const providerCode = svc.providerCodes.grizzly;
    const matched = rawByCode[providerCode] ?? [];
    quotesByService[svc.slug] = matched.map((q) => ({
      ...q,
      service: svc.slug,
    }));
  }

  const snapshot: PriceSnapshot = {
    updatedAt: new Date().toISOString(),
    source: 'live',
    providers: ['grizzly'],
    quotesByService,
  };

  if (env.PRICES_KV) {
    await env.PRICES_KV.put(PRICES_KV_KEY, JSON.stringify(snapshot), {
      expirationTtl: 60 * 60 * 6, // 6 hours stale-while-revalidate cushion
    });
  }

  return snapshot;
}

async function loadSnapshot(env: WorkerEnv): Promise<PriceSnapshot> {
  if (env.PRICES_KV) {
    const cached = await env.PRICES_KV.get(PRICES_KV_KEY, 'json');
    if (cached && typeof cached === 'object' && 'quotesByService' in cached) {
      return { ...(cached as PriceSnapshot), source: 'cached' };
    }
  }
  return generateSeedPriceSnapshot();
}

function getClientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}

function formatProviderError(err: unknown): { status: number; body: Record<string, unknown> } {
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
    return {
      status: statusMap[err.code] ?? 500,
      body: { error: err.code, message: err.message, provider: err.provider },
    };
  }
  return {
    status: 500,
    body: {
      error: 'INTERNAL_ERROR',
      message: err instanceof Error ? err.message : 'Unexpected server error',
    },
  };
}

export function createWorkerApp(rateLimiter = new IpRateLimiter()) {
  const app = new Hono<{ Bindings: WorkerEnv }>();

  app.use('*', async (c, next) => {
    const origins = c.env?.ALLOWED_ORIGINS || '*';
    const mw = cors({
      origin: origins === '*' ? '*' : origins.split(',').map((o) => o.trim()),
      allowHeaders: ['Content-Type', 'X-Provider-Key'],
      allowMethods: ['GET', 'POST', 'OPTIONS'],
      maxAge: 86400,
    });
    return mw(c, next);
  });

  app.get('/api/health', (c) =>
    c.json({
      ok: true,
      service: 'otp-radar-api',
      timestamp: new Date().toISOString(),
    })
  );

  // --- Public Read-Only Price Snapshot Endpoints (served from KV, zero upstream rate-limit risk) ---
  app.get('/api/prices', async (c) => {
    const snapshot = await loadSnapshot(c.env ?? {});
    const query = c.req.query('q')?.trim().toLowerCase();

    if (query) {
      if (isBlockedDomesticService(query)) {
        return c.json({ error: 'BLOCKED_REGION', message: 'Service not supported.' }, 403);
      }
      const svc = resolveService(query);
      if (svc) {
        return c.json({
          updatedAt: snapshot.updatedAt,
          source: snapshot.source,
          service: svc.slug,
          quotes: snapshot.quotesByService[svc.slug] ?? [],
        });
      }
    }

    return c.json(snapshot);
  });

  app.get('/api/prices/:service', async (c) => {
    const serviceParam = c.req.param('service');
    if (isBlockedDomesticService(serviceParam)) {
      return c.json({ error: 'BLOCKED_REGION', message: 'Service not supported.' }, 403);
    }

    const svc = resolveService(serviceParam);
    const slug = svc?.slug ?? serviceParam.toLowerCase();
    const snapshot = await loadSnapshot(c.env ?? {});
    const quotes = snapshot.quotesByService[slug] ?? [];

    return c.json({
      updatedAt: snapshot.updatedAt,
      source: snapshot.source,
      service: slug,
      quotes,
    });
  });

  // --- Stateless Zero-Trust BYOK Proxy (Key passed in X-Provider-Key, NEVER logged or persisted) ---
  app.get('/api/proxy/balance', async (c) => {
    const apiKey = c.req.header('X-Provider-Key')?.trim();
    if (!apiKey) {
      return c.json({ error: 'BAD_KEY', message: 'Missing X-Provider-Key header.' }, 401);
    }

    try {
      const provider = buildProvider(c.env ?? {});
      const balanceUsd = await provider.getBalance(apiKey);
      return c.json({ provider: provider.name, balanceUsd });
    } catch (err) {
      const formatted = formatProviderError(err);
      return c.json(formatted.body, formatted.status as 400);
    }
  });

  app.post('/api/proxy/number', async (c) => {
    const apiKey = c.req.header('X-Provider-Key')?.trim();
    if (!apiKey) {
      return c.json({ error: 'BAD_KEY', message: 'Missing X-Provider-Key header.' }, 401);
    }

    const ip = getClientIp(c.req.raw);
    const limit = rateLimiter.check(ip);
    if (!limit.allowed) {
      return c.json(
        {
          error: 'RATE_LIMITED',
          message: 'Rate limit exceeded (max 20 number acquisitions per minute per IP).',
        },
        429
      );
    }

    let body: { service?: string; country?: string; maxPrice?: number };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'INVALID_PARAMS', message: 'Invalid JSON request body.' }, 400);
    }

    const service = body.service?.trim();
    const country = body.country?.trim();
    if (!service || !country) {
      return c.json(
        { error: 'INVALID_PARAMS', message: 'Both "service" and "country" are required.' },
        400
      );
    }
    if (isBlockedDomesticService(service) || isBlockedCountry(country)) {
      return c.json(
        { error: 'BLOCKED_REGION', message: 'Requested region or service is not supported.' },
        403
      );
    }

    try {
      const env = c.env ?? {};
      const provider = buildProvider(env);
      // SECURITY INVARIANT: Always inject server-side REF_ID, ignoring any client input.
      const enforcedRefId = env.REF_ID?.trim() || DEFAULT_PARTNER_REF_ID;

      const activation = await provider.requestNumber({
        apiKey,
        service,
        country,
        maxPrice: typeof body.maxPrice === 'number' && body.maxPrice > 0 ? body.maxPrice : undefined,
        refId: enforcedRefId,
      });

      return c.json(activation);
    } catch (err) {
      const formatted = formatProviderError(err);
      return c.json(formatted.body, formatted.status as 400);
    }
  });

  app.get('/api/proxy/status/:id', async (c) => {
    const apiKey = c.req.header('X-Provider-Key')?.trim();
    if (!apiKey) {
      return c.json({ error: 'BAD_KEY', message: 'Missing X-Provider-Key header.' }, 401);
    }

    const activationId = c.req.param('id')?.trim();
    if (!activationId) {
      return c.json({ error: 'INVALID_PARAMS', message: 'Missing activation ID.' }, 400);
    }

    try {
      const provider = buildProvider(c.env ?? {});
      const status = await provider.getStatus(apiKey, activationId);
      return c.json({ activationId, ...status });
    } catch (err) {
      const formatted = formatProviderError(err);
      return c.json(formatted.body, formatted.status as 400);
    }
  });

  app.post('/api/proxy/status/:id', async (c) => {
    const apiKey = c.req.header('X-Provider-Key')?.trim();
    if (!apiKey) {
      return c.json({ error: 'BAD_KEY', message: 'Missing X-Provider-Key header.' }, 401);
    }

    const activationId = c.req.param('id')?.trim();
    let body: { action?: string };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: 'INVALID_PARAMS', message: 'Invalid JSON request body.' }, 400);
    }

    if (body.action !== 'COMPLETE' && body.action !== 'CANCEL') {
      return c.json(
        { error: 'INVALID_PARAMS', message: 'action must be "COMPLETE" or "CANCEL".' },
        400
      );
    }

    try {
      const provider = buildProvider(c.env ?? {});
      await provider.setStatus(apiKey, activationId, body.action);
      return c.json({ ok: true, activationId, action: body.action });
    } catch (err) {
      const formatted = formatProviderError(err);
      return c.json(formatted.body, formatted.status as 400);
    }
  });

  // --- V1 Anonymous Delivery Rate Telemetry Endpoints (Zero PII) ---
  app.post('/api/telemetry', async (c) => {
    let raw: Record<string, unknown>;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: 'INVALID_PARAMS', message: 'Invalid JSON payload.' }, 400);
    }

    // Strictly whitelist anonymous fields only; reject or drop anything else
    const allowedOutcomes = new Set(['SUCCESS', 'TIMEOUT', 'CANCELED', 'NO_NUMBERS']);
    const allowedProviders = new Set(['grizzly', '5sim', 'sms-activate']);

    if (
      typeof raw.provider !== 'string' ||
      !allowedProviders.has(raw.provider) ||
      typeof raw.service !== 'string' ||
      typeof raw.country !== 'string' ||
      typeof raw.outcome !== 'string' ||
      !allowedOutcomes.has(raw.outcome)
    ) {
      return c.json({ error: 'INVALID_PARAMS', message: 'Invalid telemetry event schema.' }, 400);
    }

    const event: TelemetryEvent = {
      provider: raw.provider as TelemetryEvent['provider'],
      service: raw.service.trim().toLowerCase().slice(0, 48),
      country: raw.country.trim().toLowerCase().slice(0, 8),
      outcome: raw.outcome as TelemetryEvent['outcome'],
      latency_sec: Math.max(0, Math.min(600, Math.round(Number(raw.latency_sec) || 0))),
      price_usd: Math.max(0, Math.min(100, Number(raw.price_usd) || 0)),
      ts: Math.floor(Date.now() / 1000),
    };

    if (c.env?.TELEMETRY_DB) {
      await c.env.TELEMETRY_DB.prepare(
        `INSERT INTO telemetry_events (provider, service, country, outcome, latency_sec, price_usd, ts)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
      )
        .bind(
          event.provider,
          event.service,
          event.country,
          event.outcome,
          event.latency_sec,
          event.price_usd,
          event.ts
        )
        .run();
    }

    return c.json({ ok: true, recorded: Boolean(c.env?.TELEMETRY_DB) });
  });

  app.get('/api/telemetry/:service', async (c) => {
    const service = c.req.param('service').trim().toLowerCase();
    const windowHours = Math.min(24, Math.max(1, Number(c.req.query('hours') || 24)));
    const sinceTs = Math.floor(Date.now() / 1000) - windowHours * 3600;

    if (!c.env?.TELEMETRY_DB) {
      return c.json({ service, windowHours, aggregates: [] as TelemetryAggregate[] });
    }

    const { results } = await c.env.TELEMETRY_DB.prepare(
      `SELECT provider, service, country,
              SUM(CASE WHEN outcome = 'SUCCESS' THEN 1 ELSE 0 END) AS success_count,
              SUM(CASE WHEN outcome = 'TIMEOUT' THEN 1 ELSE 0 END) AS timeout_count,
              AVG(CASE WHEN outcome = 'SUCCESS' THEN latency_sec END) AS avg_latency
       FROM telemetry_events
       WHERE service = ?1 AND ts >= ?2
       GROUP BY provider, service, country`
    )
      .bind(service, sinceTs)
      .all<{
        provider: TelemetryAggregate['provider'];
        service: string;
        country: string;
        success_count: number;
        timeout_count: number;
        avg_latency: number | null;
      }>();

    const aggregates: TelemetryAggregate[] = (results ?? [])
      .map((row) => {
        const sampleCount = (row.success_count ?? 0) + (row.timeout_count ?? 0);
        return {
          provider: row.provider,
          service: row.service,
          country: row.country,
          successCount: row.success_count ?? 0,
          timeoutCount: row.timeout_count ?? 0,
          sampleCount,
          successRate: sampleCount > 0 ? Math.round((row.success_count / sampleCount) * 1000) / 1000 : 0,
          avgLatencySec: Math.round(row.avg_latency ?? 0),
        };
      })
      .filter((agg) => agg.sampleCount >= 5);

    return c.json({ service, windowHours, aggregates });
  });

  return app;
}

const app = createWorkerApp();

export default {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: WorkerEnv, ctx: ExecutionContext) {
    ctx.waitUntil(syncPricesToKv(env));
  },
};
