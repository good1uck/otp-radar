import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createMockGrizzlyServer, type MockGrizzlyController } from '../../core/scripts/mock-grizzly-server.js';
import { createOtpRouterHandlers } from '../src/server.js';

function createVirtualClock() {
  let ms = 1_765_152_000_000;
  return {
    now: () => ms,
    sleep: async (delta: number) => {
      ms += delta;
    },
  };
}

describe('otp-router-mcp atomic tools E2E against Mock Grizzly Server', () => {
  let mock: MockGrizzlyController;
  const REF_ID = 'juzhihao';
  const API_KEY = 'test_grizzly_key';

  beforeAll(async () => {
    mock = await createMockGrizzlyServer({
      expectedRefId: REF_ID,
      validApiKey: API_KEY,
    });
  });

  afterAll(async () => {
    await mock.close();
  });

  beforeEach(() => {
    mock.reset({
      expectedRefId: REF_ID,
      validApiKey: API_KEY,
      waitPollsBeforeOk: 2,
      smsText: 'Your verification code is 849201',
    });
  });

  it('check_otp_prices -> acquire_otp_number (auto cheapest) -> wait_for_otp_code (extracts 849201 & completes)', async () => {
    const clock = createVirtualClock();
    const handlers = createOtpRouterHandlers({
      apiKey: API_KEY,
      baseUrl: mock.baseUrl,
      refId: REF_ID,
      pollIntervalMs: 3000,
      sleep: clock.sleep,
      now: clock.now,
    });

    const priceRes = await handlers.checkOtpPrices({ service: 'ChatGPT', limit: 3 });
    expect(priceRes.resolved_slug).toBe('openai');
    expect(priceRes.quotes).toHaveLength(3);
    expect(priceRes.quotes[0]?.country_code).toBe('id');
    expect(priceRes.quotes[0]?.price_usd).toBe(0.18);

    const acquired = await handlers.acquireOtpNumber({ service: 'OpenAI', max_price: 0.25 });
    expect(acquired.country).toBe('id');
    expect(acquired.phone_number).toMatch(/^\+62/);
    expect(acquired.cost).toBe(0.18);

    const waited = await handlers.waitForOtpCode({
      activation_id: acquired.activation_id,
      timeout_sec: 90,
      auto_cancel: true,
    });
    expect(waited.status).toBe('RECEIVED');
    if (waited.status === 'RECEIVED') {
      expect(waited.code).toBe('849201');
      expect(waited.raw_sms).toBe('Your verification code is 849201');
    }

    expect(mock.refIdViolations).toEqual([]);
  });

  it('wait_for_otp_code auto-cancels and refunds (status=8) on timeout', async () => {
    mock.updateConfig({ timeoutCountries: ['6'] });
    const clock = createVirtualClock();
    const handlers = createOtpRouterHandlers({
      apiKey: API_KEY,
      baseUrl: mock.baseUrl,
      refId: REF_ID,
      pollIntervalMs: 5000,
      sleep: clock.sleep,
      now: clock.now,
    });

    const acquired = await handlers.acquireOtpNumber({ service: 'openai', country: 'id' });
    const waited = await handlers.waitForOtpCode({
      activation_id: acquired.activation_id,
      timeout_sec: 60,
      auto_cancel: true,
    });

    expect(waited.status).toBe('TIMEOUT_CANCELED');
    const cancelCall = mock.requests.find(
      (r) =>
        r.action === 'setStatus' &&
        r.params.id === acquired.activation_id &&
        r.params.status === '8'
    );
    expect(cancelCall).toBeDefined();
    expect(mock.refIdViolations).toEqual([]);
  });
});
