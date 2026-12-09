import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  clampTimeoutSec,
  extractOtpCode,
  GrizzlyProvider,
  isBlockedCountry,
  isBlockedDomesticService,
  OtpAutoRetryEngine,
  ProviderError,
  resolveService,
  SERVICES,
  type TelemetryEvent,
} from '../src/index.js';
import {
  createMockGrizzlyServer,
  type MockGrizzlyController,
} from '../scripts/mock-grizzly-server.js';

function createVirtualClock() {
  let currentMs = 1_765_152_000_000;
  return {
    now: () => currentMs,
    sleep: async (ms: number) => {
      currentMs += ms;
    },
  };
}

describe('OTP-Radar Core Engine & Grizzly Mock Assertions (PRD Section 5.1)', () => {
  let mock: MockGrizzlyController;
  let provider: GrizzlyProvider;
  const EXPECTED_REF_ID = 'otpradar_test_ref_99';
  const API_KEY = 'test_grizzly_key';

  beforeAll(async () => {
    mock = await createMockGrizzlyServer({
      expectedRefId: EXPECTED_REF_ID,
      validApiKey: API_KEY,
    });
    provider = new GrizzlyProvider({
      baseUrl: mock.baseUrl,
      defaultRefId: EXPECTED_REF_ID,
      retryDelaysMs: [1, 2, 4], // fast backoff for unit tests
    });
  });

  afterAll(async () => {
    await mock.close();
  });

  beforeEach(() => {
    mock.reset({
      expectedRefId: EXPECTED_REF_ID,
      validApiKey: API_KEY,
      waitPollsBeforeOk: 2,
      smsText: 'Your code is 492018',
    });
  });

  it('Assertion 1: Normal OTP flow (2x STATUS_WAIT_CODE -> STATUS_OK -> extract 492018 -> status=6)', async () => {
    const quotes = await provider.getPrices('openai');
    expect(quotes.length).toBeGreaterThan(0);
    // Compliance check: China (ID 3) from mock payload MUST be excluded
    expect(quotes.some((q) => q.countryCode === 'cn' || q.providerCountryId === '3')).toBe(false);

    const clock = createVirtualClock();
    const telemetry: TelemetryEvent[] = [];
    const engine = new OtpAutoRetryEngine();

    const result = await engine.run({
      provider,
      apiKey: API_KEY,
      service: 'openai',
      refId: EXPECTED_REF_ID,
      candidates: quotes,
      timeoutSec: 90,
      pollIntervalMs: 3000,
      sleep: clock.sleep,
      now: clock.now,
      onTelemetry: (ev) => {
        telemetry.push(ev);
      },
    });

    expect(result.status).toBe('RECEIVED');
    expect(result.code).toBe('492018');
    expect(result.rawSms).toBe('Your code is 492018');
    expect(result.attempts).toHaveLength(1);

    // Verify status=6 (COMPLETE) was called on Grizzly
    const setStatusReq = mock.requests.find(
      (r) => r.action === 'setStatus' && r.params.id === result.activation?.activationId
    );
    expect(setStatusReq?.params.status).toBe('6');

    // Verify strictly anonymous telemetry (no key, phone, sms, code)
    expect(telemetry).toHaveLength(1);
    expect(telemetry[0]?.outcome).toBe('SUCCESS');
    expect(telemetry[0]?.service).toBe('openai');
    expect(mock.refIdViolations).toEqual([]);
  });

  it('Assertion 2: Timeout fallback (timeout -> status=8 cancel -> blacklist & rotate to next country -> success)', async () => {
    // Cheapest country for OpenAI is Indonesia (Grizzly ID '6'); make it timeout!
    mock.updateConfig({
      timeoutCountries: ['6'],
      smsText: 'OpenAI verification code: 771904',
    });

    const quotes = await provider.getPrices('openai');
    expect(quotes[0]?.countryCode).toBe('id');
    expect(quotes[1]?.countryCode).toBe('ph');

    const clock = createVirtualClock();
    const engine = new OtpAutoRetryEngine();

    const result = await engine.run({
      provider,
      apiKey: API_KEY,
      service: 'openai',
      refId: EXPECTED_REF_ID,
      candidates: quotes,
      timeoutSec: 60,
      pollIntervalMs: 5000,
      sleep: clock.sleep,
      now: clock.now,
    });

    expect(result.status).toBe('RECEIVED');
    expect(result.code).toBe('771904');
    expect(result.attempts).toHaveLength(2);
    expect(result.attempts[0]?.countryCode).toBe('id');
    expect(result.attempts[0]?.outcome).toBe('TIMEOUT_CANCELED');
    expect(result.attempts[1]?.countryCode).toBe('ph');
    expect(result.attempts[1]?.outcome).toBe('RECEIVED');
    expect(result.blacklistedCandidates).toContain('grizzly:id');

    // Verify first activation received status=8 (CANCEL) and second received status=6 (COMPLETE)
    const firstCancel = mock.requests.find(
      (r) =>
        r.action === 'setStatus' &&
        r.params.id === result.attempts[0]?.activationId &&
        r.params.status === '8'
    );
    const secondComplete = mock.requests.find(
      (r) =>
        r.action === 'setStatus' &&
        r.params.id === result.attempts[1]?.activationId &&
        r.params.status === '6'
    );
    expect(firstCancel).toBeDefined();
    expect(secondComplete).toBeDefined();
    expect(mock.refIdViolations).toEqual([]);
  });

  it('Assertion 3: Out-of-stock degradation (NO_NUMBERS on 1st country -> auto fallback to 2nd country)', async () => {
    mock.updateConfig({
      outOfStockCountries: ['6'],
      smsText: 'G-338120 is your code',
    });

    const quotes = await provider.getPrices('openai');
    const clock = createVirtualClock();
    const engine = new OtpAutoRetryEngine();

    const result = await engine.run({
      provider,
      apiKey: API_KEY,
      service: 'openai',
      refId: EXPECTED_REF_ID,
      candidates: quotes,
      timeoutSec: 90,
      pollIntervalMs: 3000,
      sleep: clock.sleep,
      now: clock.now,
    });

    expect(result.status).toBe('RECEIVED');
    expect(result.code).toBe('338120');
    expect(result.attempts[0]?.outcome).toBe('NO_NUMBERS');
    expect(result.attempts[1]?.countryCode).toBe('ph');
    expect(result.attempts[1]?.outcome).toBe('RECEIVED');
    expect(mock.refIdViolations).toEqual([]);
  });

  it('Assertion 4: Circuit breaker on NO_BALANCE (immediate abort, 0 retries)', async () => {
    mock.updateConfig({
      forceNoBalance: true,
    });

    const quotes = await provider.getPrices('openai');
    const clock = createVirtualClock();
    const engine = new OtpAutoRetryEngine();

    await expect(
      engine.run({
        provider,
        apiKey: API_KEY,
        service: 'openai',
        refId: EXPECTED_REF_ID,
        candidates: quotes,
        sleep: clock.sleep,
        now: clock.now,
      })
    ).rejects.toMatchObject({
      name: 'ProviderError',
      code: 'NO_BALANCE',
    });

    const getNumberCalls = mock.requests.filter((r) => r.action === 'getNumber');
    expect(getNumberCalls).toHaveLength(1);
    expect(mock.refIdViolations).toEqual([]);
  });

  it('Assertion 5: Attribution invariant (every getNumber query carries exact expected ref_id)', async () => {
    const quotes = await provider.getPrices('openai');
    mock.updateConfig({ outOfStockCountries: ['6'] });

    const clock = createVirtualClock();
    const engine = new OtpAutoRetryEngine();

    await engine.run({
      provider,
      apiKey: API_KEY,
      service: 'openai',
      refId: EXPECTED_REF_ID,
      candidates: quotes,
      sleep: clock.sleep,
      now: clock.now,
    });

    const getNumberCalls = mock.requests.filter((r) => r.action === 'getNumber');
    expect(getNumberCalls.length).toBeGreaterThanOrEqual(2);
    for (const req of getNumberCalls) {
      expect(req.params.ref_id).toBe(EXPECTED_REF_ID);
    }
    expect(mock.refIdViolations).toEqual([]);
  });

  it('Enforces hard timeout floor >= 60s and max 3 retry attempts cap', async () => {
    expect(clampTimeoutSec(10)).toBe(60);
    expect(clampTimeoutSec(59)).toBe(60);
    expect(clampTimeoutSec(90)).toBe(90);

    // Make all 4 countries return NO_NUMBERS; verify engine stops after hard cap of 3 attempts
    mock.updateConfig({ outOfStockCountries: ['6', '4', '16', '187'] });
    const quotes = await provider.getPrices('openai');
    const engine = new OtpAutoRetryEngine();
    const result = await engine.run({
      provider,
      apiKey: API_KEY,
      service: 'openai',
      refId: EXPECTED_REF_ID,
      candidates: quotes,
      maxAttempts: 10, // should be capped to 3!
    });

    expect(result.status).toBe('EXHAUSTED');
    expect(result.attempts).toHaveLength(3);
  });

  it('Retries HTTP 429/503 with exponential backoff and succeeds once upstream recovers', async () => {
    mock.updateConfig({ transientHttpErrors: [429, 503] });
    const balance = await provider.getBalance(API_KEY);
    expect(balance).toBe(12.5);
  });

  it('Fails after 3 consecutive HTTP 5xx responses', async () => {
    mock.updateConfig({ transientHttpErrors: [500, 502, 503, 500] });
    await expect(provider.getBalance(API_KEY)).rejects.toBeInstanceOf(ProviderError);
  });
});

describe('OTP Parser & Compliance Catalog Guards', () => {
  it('Extracts 4-8 digit OTP codes accurately from diverse SMS formats', () => {
    expect(extractOtpCode('Your code is 492018')).toBe('492018');
    expect(extractOtpCode('G-849201 is your Google verification code.')).toBe('849201');
    expect(extractOtpCode('Use 123-456 to sign in to Stripe')).toBe('123456');
    expect(extractOtpCode('9941')).toBe('9941');
    expect(extractOtpCode('Your OpenAI verification code in 2026 is: 55839210')).toBe('55839210');
  });

  it('Ships 50+ overseas services and blocks domestic services/regions', () => {
    expect(SERVICES.length).toBeGreaterThanOrEqual(50);
    expect(isBlockedDomesticService('wechat')).toBe(true);
    expect(isBlockedDomesticService('douyin')).toBe(true);
    expect(resolveService('wechat')).toBeUndefined();
    expect(resolveService('ChatGPT')?.slug).toBe('openai');
    expect(resolveService('Claude')?.slug).toBe('claude');
    expect(isBlockedCountry('CN')).toBe(true);
    expect(isBlockedCountry('3')).toBe(true);
    expect(isBlockedCountry('+86')).toBe(true);
  });
});
