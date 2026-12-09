import {
  isFatalProviderError,
  ProviderError,
  type ActivationResult,
  type PriceQuote,
  type ProviderName,
  type SMSProvider,
  type TelemetryEvent,
} from '../types.js';
import { sortPriceQuotes } from '../providers/registry.js';

export const MIN_TIMEOUT_SEC = 60;
export const DEFAULT_TIMEOUT_SEC = 90;
export const MAX_RETRY_ATTEMPTS_CAP = 3;
export const DEFAULT_POLL_INTERVAL_MS = 4000;

export interface WaitForOtpOptions {
  provider: SMSProvider;
  apiKey: string;
  activationId: string;
  service?: string;
  countryCode?: string;
  priceUsd?: number;
  timeoutSec?: number;
  pollIntervalMs?: number;
  autoComplete?: boolean;
  autoCancel?: boolean;
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  onPoll?: (elapsedSec: number, state: string) => void;
  onTelemetry?: (event: TelemetryEvent) => void | Promise<void>;
}

export type WaitForOtpOutcome =
  | {
      status: 'RECEIVED';
      activationId: string;
      code?: string;
      rawSms?: string;
      elapsedSec: number;
    }
  | {
      status: 'TIMEOUT_CANCELED';
      activationId: string;
      elapsedSec: number;
    }
  | {
      status: 'CANCELED';
      activationId: string;
      elapsedSec: number;
    };

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function clampTimeoutSec(timeoutSec?: number): number {
  const val = timeoutSec ?? DEFAULT_TIMEOUT_SEC;
  return Math.max(MIN_TIMEOUT_SEC, Math.floor(val));
}

export async function waitForActivationCode(
  options: WaitForOtpOptions
): Promise<WaitForOtpOutcome> {
  const timeoutSec = clampTimeoutSec(options.timeoutSec);
  const pollIntervalMs = Math.max(1000, options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS);
  const autoComplete = options.autoComplete ?? true;
  const autoCancel = options.autoCancel ?? true;
  const sleep = options.sleep ?? defaultSleep;
  const now = options.now ?? (() => Date.now());

  const startMs = now();
  const deadlineMs = startMs + timeoutSec * 1000;

  while (true) {
    if (options.signal?.aborted) {
      throw new Error('OTP wait aborted by caller.');
    }

    const status = await options.provider.getStatus(options.apiKey, options.activationId);
    const elapsedSec = Math.max(0, Math.round((now() - startMs) / 1000));
    options.onPoll?.(elapsedSec, status.state);

    if (status.state === 'RECEIVED') {
      if (autoComplete) {
        await options.provider.setStatus(options.apiKey, options.activationId, 'COMPLETE');
      }
      if (options.onTelemetry && options.service && options.countryCode) {
        await options.onTelemetry({
          provider: options.provider.name,
          service: options.service,
          country: options.countryCode,
          outcome: 'SUCCESS',
          latency_sec: elapsedSec,
          price_usd: options.priceUsd ?? 0,
          ts: Math.floor(now() / 1000),
        });
      }
      return {
        status: 'RECEIVED',
        activationId: options.activationId,
        code: status.code,
        rawSms: status.rawText,
        elapsedSec,
      };
    }

    if (status.state === 'CANCELED') {
      return {
        status: 'CANCELED',
        activationId: options.activationId,
        elapsedSec,
      };
    }

    if (now() >= deadlineMs) {
      if (autoCancel) {
        await options.provider.setStatus(options.apiKey, options.activationId, 'CANCEL');
      }
      if (options.onTelemetry && options.service && options.countryCode) {
        await options.onTelemetry({
          provider: options.provider.name,
          service: options.service,
          country: options.countryCode,
          outcome: 'TIMEOUT',
          latency_sec: elapsedSec,
          price_usd: options.priceUsd ?? 0,
          ts: Math.floor(now() / 1000),
        });
      }
      return {
        status: 'TIMEOUT_CANCELED',
        activationId: options.activationId,
        elapsedSec,
      };
    }

    const remainingMs = deadlineMs - now();
    await sleep(Math.min(pollIntervalMs, Math.max(1, remainingMs)));
  }
}

export interface AutoRetryRequest {
  provider: SMSProvider;
  apiKey: string;
  service: string;
  refId: string;
  /** Ordered candidate quotes or explicit country list */
  candidates: PriceQuote[];
  maxPrice?: number;
  timeoutSec?: number;
  maxAttempts?: number;
  pollIntervalMs?: number;
  preferHighSuccessRate?: boolean;
  signal?: AbortSignal;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  onAttemptStart?: (attempt: number, candidate: PriceQuote) => void;
  onNumberAcquired?: (attempt: number, activation: ActivationResult) => void;
  onAttemptFailed?: (attempt: number, candidate: PriceQuote, reason: string) => void;
  onTelemetry?: (event: TelemetryEvent) => void | Promise<void>;
}

export interface AutoRetryAttemptLog {
  attempt: number;
  provider: ProviderName;
  countryCode: string;
  activationId?: string;
  phoneNumber?: string;
  outcome: 'RECEIVED' | 'TIMEOUT_CANCELED' | 'NO_NUMBERS' | 'CANCELED';
}

export interface AutoRetryResult {
  status: 'RECEIVED' | 'EXHAUSTED';
  activation?: ActivationResult;
  code?: string;
  rawSms?: string;
  elapsedSec?: number;
  attempts: AutoRetryAttemptLog[];
  blacklistedCandidates: string[];
}

/**
 * Multi-provider Auto-Retry & Circuit-Breaker State Machine (PRD Module 1.2):
 * - Enforces hard ceiling of 3 attempts per task to prevent high cancel-rate bans
 * - Enforces timeout floor >= 60s
 * - Immediately aborts on NO_BALANCE / BAD_KEY / BANNED (0 retries)
 * - Auto-cancels (status=8) and rotates to next cheapest non-blacklisted country on timeout or NO_NUMBERS
 */
export class OtpAutoRetryEngine {
  private readonly sessionBlacklist = new Set<string>();

  blacklistKey(provider: ProviderName, countryCode: string): string {
    return `${provider}:${countryCode.toLowerCase()}`;
  }

  isBlacklisted(provider: ProviderName, countryCode: string): boolean {
    return this.sessionBlacklist.has(this.blacklistKey(provider, countryCode));
  }

  clearBlacklist(): void {
    this.sessionBlacklist.clear();
  }

  async run(req: AutoRetryRequest): Promise<AutoRetryResult> {
    const maxAttempts = Math.min(
      MAX_RETRY_ATTEMPTS_CAP,
      Math.max(1, req.maxAttempts ?? MAX_RETRY_ATTEMPTS_CAP)
    );
    const timeoutSec = clampTimeoutSec(req.timeoutSec);
    const orderedCandidates = sortPriceQuotes(req.candidates, req.preferHighSuccessRate).filter(
      (q) =>
        q.stock > 0 &&
        (req.maxPrice === undefined || q.priceUsd <= req.maxPrice) &&
        !this.isBlacklisted(q.provider, q.countryCode)
    );

    const attempts: AutoRetryAttemptLog[] = [];
    let attemptCount = 0;

    for (const candidate of orderedCandidates) {
      if (attemptCount >= maxAttempts) break;
      if (this.isBlacklisted(candidate.provider, candidate.countryCode)) continue;

      attemptCount += 1;
      req.onAttemptStart?.(attemptCount, candidate);

      let activation: ActivationResult;
      try {
        activation = await req.provider.requestNumber({
          apiKey: req.apiKey,
          service: req.service,
          country: candidate.countryCode,
          maxPrice: req.maxPrice,
          refId: req.refId,
        });
      } catch (err) {
        // Hard circuit breaker: fatal errors abort immediately with 0 retries
        if (isFatalProviderError(err)) {
          throw err;
        }
        if (err instanceof ProviderError && err.code === 'NO_NUMBERS') {
          this.sessionBlacklist.add(this.blacklistKey(candidate.provider, candidate.countryCode));
          attempts.push({
            attempt: attemptCount,
            provider: candidate.provider,
            countryCode: candidate.countryCode,
            outcome: 'NO_NUMBERS',
          });
          req.onAttemptFailed?.(attemptCount, candidate, 'NO_NUMBERS');
          continue;
        }
        throw err;
      }

      if (activation.cost === 0 && candidate.priceUsd > 0) {
        activation = { ...activation, cost: candidate.priceUsd };
      }

      req.onNumberAcquired?.(attemptCount, activation);

      const waitOutcome = await waitForActivationCode({
        provider: req.provider,
        apiKey: req.apiKey,
        activationId: activation.activationId,
        service: req.service,
        countryCode: candidate.countryCode,
        priceUsd: activation.cost,
        timeoutSec,
        pollIntervalMs: req.pollIntervalMs,
        autoComplete: true,
        autoCancel: true,
        signal: req.signal,
        sleep: req.sleep,
        now: req.now,
        onTelemetry: req.onTelemetry,
      });

      if (waitOutcome.status === 'RECEIVED') {
        attempts.push({
          attempt: attemptCount,
          provider: candidate.provider,
          countryCode: candidate.countryCode,
          activationId: activation.activationId,
          phoneNumber: activation.phoneNumber,
          outcome: 'RECEIVED',
        });
        return {
          status: 'RECEIVED',
          activation,
          code: waitOutcome.code,
          rawSms: waitOutcome.rawSms,
          elapsedSec: waitOutcome.elapsedSec,
          attempts,
          blacklistedCandidates: [...this.sessionBlacklist],
        };
      }

      // Timeout or canceled: blacklist this country/provider for this session & rotate
      this.sessionBlacklist.add(this.blacklistKey(candidate.provider, candidate.countryCode));
      attempts.push({
        attempt: attemptCount,
        provider: candidate.provider,
        countryCode: candidate.countryCode,
        activationId: activation.activationId,
        phoneNumber: activation.phoneNumber,
        outcome: waitOutcome.status,
      });
      req.onAttemptFailed?.(attemptCount, candidate, waitOutcome.status);
    }

    return {
      status: 'EXHAUSTED',
      attempts,
      blacklistedCandidates: [...this.sessionBlacklist],
    };
  }
}
