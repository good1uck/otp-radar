import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_GRIZZLY_BASE_URL,
  GrizzlyProvider,
  SERVICES,
  type PriceQuote,
  type PriceSnapshot,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

function loadApiKeySafely(): string {
  const fromEnv = process.env.GRIZZLY_API_KEY?.trim();
  if (fromEnv) return fromEnv;

  const keyFile = path.join(REPO_ROOT, 'key.txt');
  if (fs.existsSync(keyFile)) {
    const raw = fs.readFileSync(keyFile, 'utf8').trim();
    // Support either bare key or KEY=value format
    const line = raw.split(/\r?\n/)[0]?.trim() ?? '';
    const eqIdx = line.indexOf('=');
    const extracted = eqIdx >= 0 ? line.slice(eqIdx + 1).trim() : line;
    if (extracted) return extracted;
  }

  throw new Error(
    'No Grizzly API key found. Set GRIZZLY_API_KEY env var or place your key in repo-root key.txt (gitignored).'
  );
}

async function main() {
  const apiKey = loadApiKeySafely();
  const baseUrl = process.env.GRIZZLY_BASE_URL || DEFAULT_GRIZZLY_BASE_URL;
  const provider = new GrizzlyProvider({ baseUrl });

  console.log('[sync:catalog] Fetching live read-only prices from Grizzly SMS...');
  const rawByCode = await provider.getAllCatalogPrices(apiKey);
  const upstreamCodes = Object.keys(rawByCode);
  console.log(`[sync:catalog] Received ${upstreamCodes.length} unique upstream service codes (compliance-filtered).`);

  const quotesByService: Record<string, PriceQuote[]> = {};
  let populatedServices = 0;
  let totalQuotes = 0;

  for (const svc of SERVICES) {
    const code = svc.providerCodes.grizzly;
    const matched = rawByCode[code] ?? [];
    quotesByService[svc.slug] = matched.map((q) => ({
      ...q,
      service: svc.slug,
    }));
    if (matched.length > 0) {
      populatedServices += 1;
      totalQuotes += matched.length;
    }
  }

  const snapshot: PriceSnapshot = {
    updatedAt: new Date().toISOString(),
    source: 'live',
    providers: ['grizzly'],
    quotesByService,
  };

  const outPath = path.join(REPO_ROOT, 'apps/web/src/data/live-snapshot.json');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2), 'utf8');

  console.log(
    `[sync:catalog] Wrote live snapshot to apps/web/src/data/live-snapshot.json (${populatedServices}/${SERVICES.length} services populated, ${totalQuotes} country quotes).`
  );
}

main().catch((err) => {
  console.error('[sync:catalog] Error:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
