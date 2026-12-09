#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createOtpRouterMcpServer } from './server.js';

async function main() {
  const server = createOtpRouterMcpServer({
    apiKey: process.env.GRIZZLY_API_KEY,
    baseUrl: process.env.GRIZZLY_BASE_URL,
  });

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[otp-router-mcp] Fatal startup error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
