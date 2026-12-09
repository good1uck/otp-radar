import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GrizzlyProvider } from '../src/index.js';
import { createOtpRouterHandlers } from '../../mcp/src/server.js';
import { createWorkerApp } from '../../../apps/worker/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

function loadKey(): string {
  const keyFile = path.join(REPO_ROOT, 'key.txt');
  const raw = fs.readFileSync(keyFile, 'utf8').trim();
  const line = raw.split(/\r?\n/)[0]?.trim() ?? '';
  const eq = line.indexOf('=');
  return eq >= 0 ? line.slice(eq + 1).trim() : line;
}

async function main() {
  const apiKey = loadKey();
  if (!apiKey) throw new Error('key.txt is empty');

  console.log('=== 1. Core GrizzlyProvider.getBalance (live) ===');
  const provider = new GrizzlyProvider();
  const balance = await provider.getBalance(apiKey);
  console.log(`PASS: Balance = $${balance.toFixed(2)} USD`);

  console.log('\n=== 2. Core GrizzlyProvider.getPrices("openai") (live) ===');
  const openaiQuotes = await provider.getPrices('openai', undefined, apiKey);
  console.log(`PASS: Received ${openaiQuotes.length} in-stock countries for OpenAI.`);
  console.log('Top 3 cheapest:', openaiQuotes.slice(0, 3).map((q) => `${q.countryName} ($${q.priceUsd}, stock ${q.stock})`).join(' | '));

  console.log('\n=== 3. MCP check_otp_prices("Claude" & "Polymarket") (live) ===');
  const mcpHandlers = createOtpRouterHandlers({ apiKey });
  const claudeMcp = await mcpHandlers.checkOtpPrices({ service: 'Claude', limit: 3 });
  const polyMcp = await mcpHandlers.checkOtpPrices({ service: 'Polymarket', limit: 3 });
  console.log(`PASS: MCP Claude -> ${claudeMcp.quotes.length} quotes, cheapest: ${claudeMcp.quotes[0]?.country_name} ($${claudeMcp.quotes[0]?.price_usd})`);
  console.log(`PASS: MCP Polymarket -> ${polyMcp.quotes.length} quotes, cheapest: ${polyMcp.quotes[0]?.country_name} ($${polyMcp.quotes[0]?.price_usd})`);

  console.log('\n=== 4. Worker /api/proxy/balance (live passthrough + zero key leak check) ===');
  const app = createWorkerApp();
  const res = await app.request('/api/proxy/balance', {
    headers: { 'X-Provider-Key': apiKey },
  });
  const bodyText = await res.text();
  if (res.status !== 200) {
    throw new Error(`Worker /api/proxy/balance failed: HTTP ${res.status} ${bodyText}`);
  }
  if (bodyText.includes(apiKey)) {
    throw new Error('SECURITY FAILURE: API key leaked in Worker response!');
  }
  console.log(`PASS: Worker /api/proxy/balance HTTP 200 -> ${bodyText}`);

  console.log('\nALL LIVE READ-ONLY KEY CHECKS PASSED ($0.00 spent).');
}

main().catch((err) => {
  console.error('LIVE SMOKE TEST FAILED:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
