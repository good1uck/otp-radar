import http, { type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { URL } from 'node:url';

export interface MockActivation {
  id: string;
  service: string;
  country: string;
  phoneNumber: string;
  refId: string | null;
  polls: number;
  status: 'WAITING' | 'RECEIVED' | 'COMPLETED' | 'CANCELED';
  scenario: 'normal' | 'always_wait';
  smsText: string;
}

export interface MockGrizzlyScenarioConfig {
  expectedRefId?: string;
  validApiKey?: string;
  balanceUsd?: number;
  /** Countries (Grizzly IDs) that return NO_NUMBERS */
  outOfStockCountries?: string[];
  /** Countries (Grizzly IDs) that stay in STATUS_WAIT_CODE forever (triggering timeout cancel) */
  timeoutCountries?: string[];
  /** Force NO_BALANCE on getNumber */
  forceNoBalance?: boolean;
  /** Number of STATUS_WAIT_CODE polls before STATUS_OK (default 2) */
  waitPollsBeforeOk?: number;
  /** Raw SMS text returned on STATUS_OK */
  smsText?: string;
  /** Number of initial 429/500 responses before succeeding */
  transientHttpErrors?: number[];
}

export interface RecordedRequest {
  action: string;
  params: Record<string, string>;
  timestamp: number;
}

export interface MockGrizzlyController {
  server: Server;
  baseUrl: string;
  requests: RecordedRequest[];
  activations: Map<string, MockActivation>;
  refIdViolations: string[];
  updateConfig: (patch: Partial<MockGrizzlyScenarioConfig>) => void;
  reset: (config?: MockGrizzlyScenarioConfig) => void;
  close: () => Promise<void>;
}

const DEFAULT_PRICES_PAYLOAD = {
  '6': {
    dr: { cost: 0.18, count: 420 },
    tg: { cost: 0.32, count: 180 },
    ds: { cost: 0.12, count: 950 },
    go: { cost: 0.14, count: 610 },
    acz: { cost: 0.24, count: 140 },
  },
  '4': {
    dr: { cost: 0.21, count: 310 },
    tg: { cost: 0.35, count: 120 },
    ds: { cost: 0.14, count: 700 },
    go: { cost: 0.16, count: 520 },
    acz: { cost: 0.26, count: 95 },
  },
  '16': {
    dr: { cost: 0.34, count: 205 },
    tg: { cost: 0.48, count: 290 },
    ds: { cost: 0.22, count: 410 },
    go: { cost: 0.25, count: 300 },
    acz: { cost: 0.38, count: 80 },
  },
  '187': {
    dr: { cost: 0.45, count: 150 },
    tg: { cost: 0.62, count: 90 },
    ds: { cost: 0.28, count: 220 },
    go: { cost: 0.31, count: 190 },
    acz: { cost: 0.49, count: 65 },
  },
  // Intentionally include China (ID 3) in upstream mock to prove client filters it out!
  '3': {
    dr: { cost: 0.05, count: 999 },
  },
};

export async function createMockGrizzlyServer(
  initialConfig: MockGrizzlyScenarioConfig = {},
  port = 0
): Promise<MockGrizzlyController> {
  let config: MockGrizzlyScenarioConfig = {
    expectedRefId: 'juzhihao',
    validApiKey: 'test_grizzly_key',
    balanceUsd: 12.5,
    outOfStockCountries: [],
    timeoutCountries: [],
    forceNoBalance: false,
    waitPollsBeforeOk: 2,
    smsText: 'Your code is 492018',
    transientHttpErrors: [],
    ...initialConfig,
  };

  let nextId = 10001;
  const requests: RecordedRequest[] = [];
  const activations = new Map<string, MockActivation>();
  const refIdViolations: string[] = [];

  const sendText = (res: ServerResponse, status: number, body: string) => {
    res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(body);
  };

  const handleRequest = (req: IncomingMessage, res: ServerResponse) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (!reqUrl.pathname.endsWith('/stubs/handler_api.php')) {
      sendText(res, 404, 'NOT_FOUND');
      return;
    }

    if (config.transientHttpErrors && config.transientHttpErrors.length > 0) {
      const nextStatus = config.transientHttpErrors.shift()!;
      sendText(res, nextStatus, `TRANSIENT_HTTP_${nextStatus}`);
      return;
    }

    const params: Record<string, string> = {};
    for (const [k, v] of reqUrl.searchParams.entries()) {
      params[k] = v;
    }
    const action = params.action ?? '';
    requests.push({ action, params, timestamp: Date.now() });

    if (action === 'getPrices') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(DEFAULT_PRICES_PAYLOAD));
      return;
    }

    // Auth check for stateful actions
    if (config.validApiKey && params.api_key !== config.validApiKey) {
      sendText(res, 200, 'BAD_KEY');
      return;
    }

    if (action === 'getBalance') {
      sendText(res, 200, `ACCESS_BALANCE:${(config.balanceUsd ?? 0).toFixed(2)}`);
      return;
    }

    if (action === 'getNumber') {
      const refId = params.ref_id ?? null;
      if (config.expectedRefId && refId !== config.expectedRefId) {
        refIdViolations.push(
          `Expected ref_id=${config.expectedRefId}, received ref_id=${String(refId)}`
        );
      }

      if (config.forceNoBalance) {
        sendText(res, 200, 'NO_BALANCE');
        return;
      }

      const country = params.country ?? '';
      const service = params.service ?? '';

      if (config.outOfStockCountries?.includes(country)) {
        sendText(res, 200, 'NO_NUMBERS');
        return;
      }

      const id = String(nextId++);
      const phoneNumber = `+62812000${id}`;
      const isTimeoutCountry = config.timeoutCountries?.includes(country) ?? false;

      activations.set(id, {
        id,
        service,
        country,
        phoneNumber,
        refId,
        polls: 0,
        status: 'WAITING',
        scenario: isTimeoutCountry ? 'always_wait' : 'normal',
        smsText: config.smsText ?? 'Your code is 492018',
      });

      sendText(res, 200, `ACCESS_NUMBER:${id}:${phoneNumber}`);
      return;
    }

    if (action === 'getStatus') {
      const id = params.id ?? '';
      const act = activations.get(id);
      if (!act) {
        sendText(res, 200, 'NO_ACTIVATION');
        return;
      }
      if (act.status === 'CANCELED') {
        sendText(res, 200, 'STATUS_CANCEL');
        return;
      }

      act.polls += 1;
      const waitThreshold = config.waitPollsBeforeOk ?? 2;
      if (act.scenario === 'always_wait' || act.polls <= waitThreshold) {
        sendText(res, 200, 'STATUS_WAIT_CODE');
        return;
      }

      act.status = 'RECEIVED';
      sendText(res, 200, `STATUS_OK:${act.smsText}`);
      return;
    }

    if (action === 'setStatus') {
      const id = params.id ?? '';
      const status = params.status ?? '';
      const act = activations.get(id);
      if (!act) {
        sendText(res, 200, 'NO_ACTIVATION');
        return;
      }
      if (status === '6') {
        act.status = 'COMPLETED';
        sendText(res, 200, 'ACCESS_ACTIVATION');
        return;
      }
      if (status === '8') {
        act.status = 'CANCELED';
        sendText(res, 200, 'ACCESS_CANCEL');
        return;
      }
      sendText(res, 200, 'ACCESS_READY');
      return;
    }

    sendText(res, 200, 'BAD_ACTION');
  };

  const server = http.createServer(handleRequest);
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;
  const baseUrl = `http://127.0.0.1:${actualPort}/stubs/handler_api.php`;

  return {
    server,
    baseUrl,
    requests,
    activations,
    refIdViolations,
    updateConfig(patch) {
      config = { ...config, ...patch };
    },
    reset(nextConfig = {}) {
      requests.length = 0;
      activations.clear();
      refIdViolations.length = 0;
      nextId = 10001;
      config = {
        expectedRefId: 'juzhihao',
        validApiKey: 'test_grizzly_key',
        balanceUsd: 12.5,
        outOfStockCountries: [],
        timeoutCountries: [],
        forceNoBalance: false,
        waitPollsBeforeOk: 2,
        smsText: 'Your code is 492018',
        transientHttpErrors: [],
        ...nextConfig,
      };
    },
    close() {
      return new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      );
    },
  };
}

// Allow running standalone via `pnpm mock:grizzly`
const isMain =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));

if (isMain) {
  const port = Number(process.env.MOCK_PORT ?? 4199);
  const expectedRefId = process.env.REF_ID ?? 'juzhihao';
  const validApiKey = process.env.GRIZZLY_API_KEY ?? 'test_grizzly_key';

  createMockGrizzlyServer({ expectedRefId, validApiKey }, port).then((ctrl) => {
    console.log(`[Mock Grizzly SMS Server] listening at ${ctrl.baseUrl}`);
    console.log(`[Mock Grizzly SMS Server] validApiKey=${validApiKey} expectedRefId=${expectedRefId}`);
  });
}
