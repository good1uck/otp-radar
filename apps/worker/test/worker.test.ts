import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createMockGrizzlyServer,
  type MockGrizzlyController,
} from '../../../packages/core/scripts/mock-grizzly-server.js';
import {
  createWorkerApp,
  IpRateLimiter,
  PRICES_KV_KEY,
  syncPricesToKv,
  type WorkerEnv,
} from '../src/index.js';

function createMemoryKv(): KVNamespace {
  const store = new Map<string, string>();
  return {
    get: async (key: string, type?: string) => {
      const val = store.get(key);
      if (val === undefined) return null;
      return type === 'json' ? JSON.parse(val) : val;
    },
    put: async (key: string, value: string) => {
      store.set(key, value);
    },
  } as unknown as KVNamespace;
}

describe('Cloudflare Worker Proxy, Rate Limiter & Cron Price Sync', () => {
  let mock: MockGrizzlyController;
  let env: WorkerEnv;
  let rateLimiter: IpRateLimiter;
  const SERVER_REF_ID = 'server_enforced_ref_2026';
  const API_KEY = 'test_grizzly_key';

  beforeAll(async () => {
    mock = await createMockGrizzlyServer({
      expectedRefId: SERVER_REF_ID,
      validApiKey: API_KEY,
    });
  });

  afterAll(async () => {
    await mock.close();
  });

  beforeEach(() => {
    mock.reset({
      expectedRefId: SERVER_REF_ID,
      validApiKey: API_KEY,
      waitPollsBeforeOk: 1,
      smsText: 'Code: 601928',
    });
    rateLimiter = new IpRateLimiter();
    env = {
      PRICES_KV: createMemoryKv(),
      REF_ID: SERVER_REF_ID,
      GRIZZLY_BASE_URL: mock.baseUrl,
    };
  });

  it('Syncs live upstream prices into KV via cron handler and serves them from /api/prices', async () => {
    const snapshot = await syncPricesToKv(env);
    expect(snapshot.source).toBe('live');
    expect(snapshot.quotesByService.openai?.length).toBeGreaterThan(0);
    // Confirm China (ID 3) was filtered out during sync
    expect(snapshot.quotesByService.openai?.some((q) => q.countryCode === 'cn')).toBe(false);

    const stored = await env.PRICES_KV!.get(PRICES_KV_KEY, 'json');
    expect(stored).toBeTruthy();

    const app = createWorkerApp(rateLimiter);
    const res = await app.request('/api/prices/openai', {}, env);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { source: string; quotes: Array<{ countryCode: string }> };
    expect(data.source).toBe('cached');
    expect(data.quotes[0]?.countryCode).toBe('id');
  });

  it('Enforces server-side REF_ID on /api/proxy/number even if client attempts to override refId', async () => {
    const app = createWorkerApp(rateLimiter);

    // Balance check using X-Provider-Key
    const balRes = await app.request(
      '/api/proxy/balance',
      { headers: { 'X-Provider-Key': API_KEY } },
      env
    );
    expect(balRes.status).toBe(200);
    expect(await balRes.json()).toEqual({ provider: 'grizzly', balanceUsd: 12.5 });

    // Number acquisition attempting to inject a rogue refId in request body
    const numRes = await app.request(
      '/api/proxy/number',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Provider-Key': API_KEY,
          'CF-Connecting-IP': '203.0.113.10',
        },
        body: JSON.stringify({
          service: 'openai',
          country: 'id',
          refId: 'attacker_spoofed_ref',
          ref_id: 'attacker_spoofed_ref',
        }),
      },
      env
    );

    expect(numRes.status).toBe(200);
    const activation = (await numRes.json()) as { activationId: string; phoneNumber: string };
    expect(activation.activationId).toBeTruthy();
    // Ensure response does NOT leak the API key
    expect(JSON.stringify(activation)).not.toContain(API_KEY);
    // Verify mock server saw exact SERVER_REF_ID
    expect(mock.refIdViolations).toEqual([]);
  });

  it('Enforces per-IP rate limit of 20 number acquisitions per minute', async () => {
    const app = createWorkerApp(rateLimiter);
    for (let i = 0; i < 20; i++) {
      const res = await app.request(
        '/api/proxy/number',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Provider-Key': API_KEY,
            'CF-Connecting-IP': '198.51.100.7',
          },
          body: JSON.stringify({ service: 'openai', country: 'id' }),
        },
        env
      );
      expect(res.status).toBe(200);
    }

    // 21st request in same minute must be rate limited (429)
    const blocked = await app.request(
      '/api/proxy/number',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Provider-Key': API_KEY,
          'CF-Connecting-IP': '198.51.100.7',
        },
        body: JSON.stringify({ service: 'openai', country: 'id' }),
      },
      env
    );
    expect(blocked.status).toBe(429);
  });

  it('Rejects blocked domestic regions and accepts valid anonymous telemetry', async () => {
    const app = createWorkerApp(rateLimiter);

    const blockedRes = await app.request(
      '/api/proxy/number',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Provider-Key': API_KEY,
        },
        body: JSON.stringify({ service: 'openai', country: 'cn' }),
      },
      env
    );
    expect(blockedRes.status).toBe(403);

    const telemetryRes = await app.request(
      '/api/telemetry',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'grizzly',
          service: 'openai',
          country: 'id',
          outcome: 'SUCCESS',
          latency_sec: 18,
          price_usd: 0.22,
          ts: 1765152000,
        }),
      },
      env
    );
    expect(telemetryRes.status).toBe(200);
    expect(await telemetryRes.json()).toEqual({ ok: true, recorded: false });
  });
});
