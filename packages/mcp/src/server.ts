import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  clampTimeoutSec,
  DEFAULT_PARTNER_REF_ID,
  GrizzlyProvider,
  ProviderError,
  ProviderRegistry,
  resolveService,
  waitForActivationCode,
  type SMSProvider,
} from '@otp-radar/core';

export interface OtpRouterMcpOptions {
  apiKey?: string;
  baseUrl?: string;
  refId?: string;
  pollIntervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  provider?: SMSProvider;
}

export interface OtpRouterToolHandlers {
  checkOtpPrices(args: { service: string; limit?: number; country?: string }): Promise<{
    service: string;
    resolved_slug: string;
    provider: string;
    quotes: Array<{
      country_code: string;
      country_name: string;
      price_usd: number;
      stock: number;
    }>;
  }>;
  acquireOtpNumber(args: {
    service: string;
    country?: string;
    max_price?: number;
  }): Promise<{
    activation_id: string;
    phone_number: string;
    country: string;
    country_name: string;
    provider: string;
    cost: number;
  }>;
  waitForOtpCode(args: {
    activation_id: string;
    timeout_sec?: number;
    auto_cancel?: boolean;
  }): Promise<
    | { status: 'RECEIVED'; activation_id: string; code?: string; raw_sms?: string; elapsed_sec: number }
    | { status: 'TIMEOUT_CANCELED'; activation_id: string; elapsed_sec: number }
    | { status: 'CANCELED'; activation_id: string; elapsed_sec: number }
  >;
}

/**
 * Creates the pure tool handlers backed by @otp-radar/core so they can be
 * invoked both by the MCP stdio server and directly in unit/integration tests.
 */
export function createOtpRouterHandlers(options: OtpRouterMcpOptions = {}): OtpRouterToolHandlers {
  const refId = options.refId?.trim() || DEFAULT_PARTNER_REF_ID;
  const provider =
    options.provider ??
    new GrizzlyProvider({
      baseUrl: options.baseUrl ?? process.env.GRIZZLY_BASE_URL,
      defaultRefId: refId,
    });
  const registry = new ProviderRegistry([provider]);

  const getApiKey = (): string => {
    const key = (options.apiKey ?? process.env.GRIZZLY_API_KEY ?? '').trim();
    if (!key) {
      throw new ProviderError(
        'BAD_KEY',
        'GRIZZLY_API_KEY environment variable is required. Set it in your MCP client config.',
        'grizzly'
      );
    }
    return key;
  };

  return {
    async checkOtpPrices({ service, limit = 5, country }) {
      const resolved = resolveService(service);
      const quotes = await registry.getAggregatedPrices(service, {
        country,
        apiKeys: {
          grizzly: (options.apiKey ?? process.env.GRIZZLY_API_KEY ?? '').trim() || undefined,
        },
      });

      const cappedLimit = Math.min(20, Math.max(1, Math.floor(limit)));
      return {
        service,
        resolved_slug: resolved?.slug ?? service.toLowerCase(),
        provider: provider.name,
        quotes: quotes.slice(0, cappedLimit).map((q) => ({
          country_code: q.countryCode,
          country_name: q.countryName,
          price_usd: q.priceUsd,
          stock: q.stock,
        })),
      };
    },

    async acquireOtpNumber({ service, country, max_price }) {
      const apiKey = getApiKey();
      let targetCountry = country?.trim();
      let estimatedCost = 0;

      if (!targetCountry) {
        const quotes = await provider.getPrices(service, undefined, apiKey);
        const eligible = quotes.filter(
          (q) => q.stock > 0 && (max_price === undefined || q.priceUsd <= max_price)
        );
        const best = eligible[0];
        if (!best) {
          throw new ProviderError(
            'NO_NUMBERS',
            max_price !== undefined
              ? `No in-stock numbers found for "${service}" at or below $${max_price}.`
              : `No in-stock numbers currently available for "${service}".`,
            provider.name
          );
        }
        targetCountry = best.countryCode;
        estimatedCost = best.priceUsd;
      }

      const activation = await provider.requestNumber({
        apiKey,
        service,
        country: targetCountry,
        maxPrice: max_price,
        refId,
      });

      return {
        activation_id: activation.activationId,
        phone_number: activation.phoneNumber,
        country: activation.countryCode,
        country_name: activation.countryName,
        provider: activation.provider,
        cost: activation.cost > 0 ? activation.cost : estimatedCost,
      };
    },

    async waitForOtpCode({ activation_id, timeout_sec = 90, auto_cancel = true }) {
      const apiKey = getApiKey();
      const clampedTimeout = clampTimeoutSec(timeout_sec);

      const outcome = await waitForActivationCode({
        provider,
        apiKey,
        activationId: activation_id,
        timeoutSec: clampedTimeout,
        autoCancel: auto_cancel,
        autoComplete: true,
        pollIntervalMs: options.pollIntervalMs ?? 4000,
        sleep: options.sleep,
        now: options.now,
      });

      if (outcome.status === 'RECEIVED') {
        return {
          status: 'RECEIVED',
          activation_id: outcome.activationId,
          code: outcome.code,
          raw_sms: outcome.rawSms,
          elapsed_sec: outcome.elapsedSec,
        };
      }

      return {
        status: outcome.status,
        activation_id: outcome.activationId,
        elapsed_sec: outcome.elapsedSec,
      };
    },
  };
}

export function createOtpRouterMcpServer(options: OtpRouterMcpOptions = {}): McpServer {
  const handlers = createOtpRouterHandlers(options);

  const server = new McpServer({
    name: 'otp-router-mcp',
    version: '0.1.0',
  });

  const jsonResult = (data: unknown) => ({
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  });

  const errorResult = (err: unknown) => ({
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(
          {
            error: err instanceof ProviderError ? err.code : 'UNKNOWN_ERROR',
            message: err instanceof Error ? err.message : String(err),
          },
          null,
          2
        ),
      },
    ],
  });

  server.tool(
    'check_otp_prices',
    'Check live virtual SMS number prices and available stock for a service (accepts natural names like "OpenAI", "Claude", "Discord", "Telegram" or provider codes). Filters out zero-stock countries and sorts cheapest first.',
    {
      service: z.string().min(1).describe('Service name or code, e.g. "openai", "claude", "discord", "telegram"'),
      limit: z.number().int().min(1).max(20).optional().default(5).describe('Max number of cheapest countries to return (default 5)'),
      country: z.string().optional().describe('Optional ISO country code (e.g. "id", "gb", "us") or country name'),
    },
    async (args) => {
      try {
        return jsonResult(await handlers.checkOtpPrices(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.tool(
    'acquire_otp_number',
    'Rent a virtual phone number for SMS OTP verification. Omit country to automatically select the cheapest in-stock country. Uses your local GRIZZLY_API_KEY and injects open-source partner attribution at no extra cost.',
    {
      service: z.string().min(1).describe('Service name or code, e.g. "openai", "claude", "discord"'),
      country: z.string().optional().describe('Optional ISO country code (e.g. "id", "ph", "gb"). Omit to auto-select cheapest in-stock.'),
      max_price: z.number().positive().optional().describe('Optional maximum acceptable price in USD'),
    },
    async (args) => {
      try {
        return jsonResult(await handlers.acquireOtpNumber(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  server.tool(
    'wait_for_otp_code',
    'Silently poll for an incoming SMS verification code on an active activation_id. Automatically extracts the 4-8 digit OTP and marks complete (status=6) on receipt, or cancels & refunds (status=8) on timeout (minimum 60s).',
    {
      activation_id: z.string().min(1).describe('The activation_id returned by acquire_otp_number'),
      timeout_sec: z.number().int().min(60).max(600).optional().default(90).describe('Seconds to wait before auto-cancel refund (default 90, minimum 60)'),
      auto_cancel: z.boolean().optional().default(true).describe('Automatically cancel and refund activation on timeout (default true)'),
    },
    async (args) => {
      try {
        return jsonResult(await handlers.waitForOtpCode(args));
      } catch (err) {
        return errorResult(err);
      }
    }
  );

  return server;
}
