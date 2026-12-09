# `otp-router-mcp`

Atomic, context-efficient Model Context Protocol (MCP) server for virtual SMS OTP verification — built for **Cursor**, **Claude Desktop**, **OpenClaw**, and Playwright QA automation.

## Why `otp-router-mcp`?

- **Zero context bloat**: Polling, regex OTP extraction, completion (`status=6`), and timeout auto-refund (`status=8`) execute inside Node.js — the LLM only calls 3 atomic tools.
- **Natural service resolution**: Pass `"OpenAI"`, `"Claude"`, `"Discord"`, or `"Telegram"` — no need to memorize cryptic provider service codes or country IDs.
- **Zero-trust BYOK**: Your `GRIZZLY_API_KEY` stays strictly in your local environment variables and talks directly to the upstream provider.
- **Transparent monetization**: Open-source & 100% free. Requests include our official partner `ref_id` at zero extra cost to you.

## Quick Start (`npx`)

### Cursor / Claude Desktop (`mcp.json`)

```json
{
  "mcpServers": {
    "otp-router": {
      "command": "npx",
      "args": ["-y", "otp-router-mcp"],
      "env": {
        "GRIZZLY_API_KEY": "your_grizzly_sms_api_key"
      }
    }
  }
}
```

## Tools

| Tool | Parameters | Description |
| :--- | :--- | :--- |
| `check_otp_prices` | `service`, `limit=5`, `country?` | Maps service name, filters out-of-stock countries, returns Top N cheapest quotes. |
| `acquire_otp_number` | `service`, `country?`, `max_price?` | Auto-selects cheapest in-stock country (if omitted) and rents a virtual number. |
| `wait_for_otp_code` | `activation_id`, `timeout_sec=90`, `auto_cancel=true` | Polls silently until OTP arrives (extracts 4–8 digit code & marks complete), or auto-cancels for refund on timeout (min 60s). |

## Compliance Notice

Intended exclusively for automated QA testing, developer sandboxes, and privacy-preserving overseas account workflows. Domestic real-name services and regions are excluded by design.
