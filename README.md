# OTP-Radar

**Real-Time Multi-Provider Virtual SMS Price Radar + Zero-Trust BYOK Auto-Retry Console + Atomic MCP Router (`otp-router-mcp`).**

> **Zero Fund Custody & Open-Source Attribution**: OTP-Radar never holds user funds and never stores or logs user API keys. All web console keys live strictly in browser `localStorage`; MCP keys live strictly in local environment variables. The tool is 100% free and funded solely via official upstream partner `ref_id` attribution at zero extra cost to users.

---

## Monorepo Architecture

| Package / App | Path | Responsibility |
| :--- | :--- | :--- |
| **`@otp-radar/core`** | `packages/core` | Unified `SMSProvider` interface, `GrizzlyProvider`, 50-service & 24-country compliance-filtered catalog, 4–8 digit OTP parser, `OtpAutoRetryEngine` (timeout cancel + session blacklist + 3-attempt hard cap + fatal circuit breaker), and local Mock Grizzly Server. |
| **`otp-router-mcp`** | `packages/mcp` | npm-publishable (`npx -y otp-router-mcp`) stdio MCP server exposing 3 atomic tools (`check_otp_prices`, `acquire_otp_number`, `wait_for_otp_code`) backed by `@otp-radar/core`. |
| **`@otp-radar/worker`** | `apps/worker` | Stateless Cloudflare Worker: 15-min Cron price sync to KV, zero-logging `X-Provider-Key` CORS proxy with forced server-side `REF_ID` injection & 20 req/min/IP rate limiter, plus V1 anonymous telemetry D1 endpoints. |
| **`@otp-radar/web`** | `apps/web` | Astro + React Islands + Tailwind CSS site deployed to Cloudflare Pages: Live Price Radar (`/`), 300+ static pSEO landing pages (`/price/[service]` & `/price/[service]/[country]`), BYOK Rapid Console (`/console`), MCP Config Generator (`/mcp`), and auto-generated `sitemap-index.xml`. |

---

## Quick Start (Local Development & `$0` Testing)

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Build all packages and static site (300+ pSEO pages)
pnpm build

# 3. Run all automated tests (Core 5-assertion Mock Suite + MCP E2E + Worker Proxy/Rate-Limit Suite)
pnpm test
```

### Run Local End-to-End Stack Against Mock Grizzly Server (`$0` cost)

```bash
# Terminal 1: Start local Mock Grizzly Server on http://127.0.0.1:4199/stubs/handler_api.php
pnpm mock:grizzly

# Terminal 2: Start Cloudflare Worker locally (point GRIZZLY_BASE_URL in apps/worker/.dev.vars to mock server)
pnpm dev:worker

# Terminal 3: Start Astro web app (http://localhost:4321)
pnpm dev:web
```

---

## Deployment (Zero Fixed Infrastructure Cost)

### 1. Deploy Cloudflare Worker (`apps/worker`)
1. Create KV namespace: `wrangler kv namespace create PRICES_KV` and paste the ID into `apps/worker/wrangler.toml`.
2. Set your partner `REF_ID` in `apps/worker/wrangler.toml` (and optional `GRIZZLY_CRON_API_KEY` via `wrangler secret put GRIZZLY_CRON_API_KEY`).
3. Deploy: `pnpm --filter @otp-radar/worker deploy`.
4. *(V1 Optional)* Create D1 database (`wrangler d1 create otp-radar-telemetry`) and apply `apps/worker/migrations/0001_telemetry.sql`.

### 2. Deploy Astro Web App to Cloudflare Pages (`apps/web`)
- Build command: `pnpm install && pnpm --filter @otp-radar/core build && pnpm --filter @otp-radar/web build`
- Build output directory: `apps/web/dist`
- Environment variables:
  - `PUBLIC_SITE_URL`: your production domain (e.g. `https://otpradar.dev`)
  - `PUBLIC_API_BASE_URL`: your deployed Cloudflare Worker URL
  - `PUBLIC_AFFILIATE_GRIZZLY_URL`: your partner affiliate landing URL

### 3. Publish `otp-router-mcp` to npm (`packages/mcp`)
```bash
pnpm --filter @otp-radar/core build
pnpm --filter otp-router-mcp build
cd packages/mcp && npm publish --access public
```

---

## Compliance Notice

OTP-Radar is strictly designed for overseas automated QA testing, CI/CD staging pipelines, AI agent sandboxes, and privacy isolation. Chinese domestic phone ranges (`+86` / `CN`) and domestic real-name apps are excluded across the catalog, Worker proxy, and MCP router.
