import { useMemo, useState } from 'react';
import CopyButton from './CopyButton';
import { useLang } from '../lib/i18n';

type ClientId = 'cursor' | 'claude-desktop' | 'openclaw' | 'claude-code';

const CLIENTS: Array<{ id: ClientId; label: string; fileHint: string }> = [
  { id: 'cursor', label: 'Cursor', fileHint: '.cursor/mcp.json' },
  { id: 'claude-desktop', label: 'Claude Desktop', fileHint: 'claude_desktop_config.json' },
  { id: 'openclaw', label: 'OpenClaw', fileHint: 'SKILL.md' },
  { id: 'claude-code', label: 'Claude Code CLI', fileHint: 'Shell command' },
];

export default function McpConfigGenerator() {
  const [lang] = useLang();
  const zh = lang === 'zh';
  const [client, setClient] = useState<ClientId>('cursor');
  const [apiKeyPlaceholder, setApiKeyPlaceholder] = useState('');

  const effectiveKey = apiKeyPlaceholder.trim() || 'YOUR_GRIZZLY_API_KEY';

  const snippet = useMemo(() => {
    if (client === 'cursor' || client === 'claude-desktop') {
      return JSON.stringify(
        {
          mcpServers: {
            'otp-router': {
              command: 'npx',
              args: ['-y', 'otp-router-mcp'],
              env: {
                GRIZZLY_API_KEY: effectiveKey,
              },
            },
          },
        },
        null,
        2
      );
    }

    if (client === 'claude-code') {
      return `claude mcp add otp-router -e GRIZZLY_API_KEY=${effectiveKey} -- npx -y otp-router-mcp`;
    }

    return `---
name: otp-verification-router
description: Rent temporary overseas virtual phone numbers and wait for SMS OTP codes automatically during QA testing.
---

# OTP Router MCP Skill

Configure the \`otp-router-mcp\` stdio server in your agent runtime:

\`\`\`json
{
  "command": "npx",
  "args": ["-y", "otp-router-mcp"],
  "env": {
    "GRIZZLY_API_KEY": "${effectiveKey}"
  }
}
\`\`\`

## Recommended Tool Workflow
1. Call \`check_otp_prices({ service: "openai", limit: 5 })\` to verify stock and cheapest country.
2. Call \`acquire_otp_number({ service: "openai", max_price: 0.35 })\` to auto-select cheapest in-stock number.
3. Enter the returned \`phone_number\` in your Playwright / browser signup form.
4. Call \`wait_for_otp_code({ activation_id, timeout_sec: 90, auto_cancel: true })\` — polling, regex extraction, completion, and timeout refund happen inside the MCP runtime.`;
  }, [client, effectiveKey]);

  const activeClient = CLIENTS.find((c) => c.id === client)!;

  return (
    <div className="space-y-6">
      <div
        className="rounded-2xl border p-5 sm:p-6"
        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--card)' }}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-bold">
              {zh ? '1. 选择你的 AI Agent 客户端' : '1. Choose your AI Agent Client'}
            </h2>
            <p className="text-sm" style={{ color: 'var(--muted)' }}>
              {zh ? '免克隆、免编译，通过 ' : 'Zero-clone, zero-build setup via '}
              <code>npx -y otp-router-mcp</code>
              {zh ? ' 一键接入。' : '.'}
            </p>
          </div>

          <div className="w-full sm:w-72">
            <label htmlFor="mcp-key-preview" className="mb-1 block text-xs font-medium">
              {zh
                ? '可选：预览填入 API Key（仅在本地浏览器内存中渲染）'
                : 'Optional API Key (stays locally in browser memory only)'}
            </label>
            <input
              id="mcp-key-preview"
              type="text"
              value={apiKeyPlaceholder}
              onChange={(e) => setApiKeyPlaceholder(e.target.value)}
              placeholder="YOUR_GRIZZLY_API_KEY"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="min-h-10 w-full rounded-lg border px-3 font-mono text-xs"
              style={{
                borderColor: 'var(--border)',
                backgroundColor: 'var(--bg)',
                color: 'var(--fg)',
              }}
            />
          </div>
        </div>

        {/* Client Tabs */}
        <div
          role="tablist"
          aria-label="MCP Client Configurations"
          className="mt-5 flex flex-wrap gap-2 border-b pb-3"
          style={{ borderColor: 'var(--border)' }}
        >
          {CLIENTS.map((item) => {
            const selected = item.id === client;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setClient(item.id)}
                className="cursor-pointer rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors"
                style={{
                  borderColor: selected ? 'var(--accent)' : 'var(--border)',
                  backgroundColor: selected
                    ? 'color-mix(in srgb, var(--accent) 16%, transparent)'
                    : 'var(--bg)',
                  color: selected ? 'var(--accent)' : 'var(--fg)',
                }}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Snippet Display */}
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs" style={{ color: 'var(--muted)' }}>
              Target: {activeClient.fileHint}
            </span>
            <CopyButton
              text={snippet}
              label={zh ? '复制配置' : 'Copy Config'}
              ariaLabel={`Copy ${activeClient.label} configuration`}
            />
          </div>
          <pre
            tabIndex={0}
            className="overflow-x-auto rounded-xl p-4 font-mono text-xs leading-relaxed sm:text-sm"
          >
            <code id="mcp-config-snippet">{snippet}</code>
          </pre>
        </div>
      </div>
    </div>
  );
}
