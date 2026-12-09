import { useEffect, useMemo, useRef, useState } from 'react';
import {
  clampTimeoutSec,
  COUNTRIES,
  COUNTRY_BY_CODE,
  extractOtpCode,
  MAX_RETRY_ATTEMPTS_CAP,
  resolveService,
  SERVICES,
  type PriceQuote,
  type PriceSnapshot,
} from '@otp-radar/core';
import { API_BASE_URL, buildGrizzlyAffiliateUrl, GITHUB_REPO_URL } from '../lib/config';
import { useLang } from '../lib/i18n';
import CopyButton from './CopyButton';

const STORAGE_KEY_API = 'otpradar_grizzly_key';
const STORAGE_KEY_PROXY = 'otpradar_worker_url';

interface ByokConsoleProps {
  initialSnapshot: PriceSnapshot;
}

type TaskStatus =
  | 'ACQUIRING'
  | 'POLLING'
  | 'ROTATING'
  | 'RECEIVED'
  | 'COMPLETED'
  | 'CANCELED'
  | 'ERROR';

interface VerificationTask {
  localId: string;
  activationId?: string;
  serviceSlug: string;
  serviceName: string;
  countryCode: string;
  countryName: string;
  phoneNumber?: string;
  costUsd: number;
  status: TaskStatus;
  attempt: number;
  maxAttempts: number;
  timeoutSec: number;
  remainingSec: number;
  code?: string;
  rawSms?: string;
  errorMessage?: string;
  blacklisted: string[];
  startedAt: number;
  isDemo: boolean;
}

function playOtpChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [659.25, 880, 1046.5];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.1);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.1);
      gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + i * 0.1 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.1 + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.1);
      osc.stop(ctx.currentTime + i * 0.1 + 0.26);
    });
  } catch {
    // Ignore audio context autoplay errors
  }
}

function notifyBrowserOtp(serviceName: string, code: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    new Notification(`OTP Received — ${serviceName}`, {
      body: `Verification code: ${code}`,
    });
  }
}

export default function ByokConsole({ initialSnapshot }: ByokConsoleProps) {
  const [lang] = useLang();
  const zh = lang === 'zh';
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [proxyUrl, setProxyUrl] = useState(API_BASE_URL || '');
  const [demoMode, setDemoMode] = useState(false);
  const [balanceUsd, setBalanceUsd] = useState<number | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [checkingBalance, setCheckingBalance] = useState(false);

  const [serviceInput, setServiceInput] = useState('OpenAI / ChatGPT');
  const [serviceSlug, setServiceSlug] = useState('openai');
  const [autoCheapest, setAutoCheapest] = useState(true);
  const [countryCode, setCountryCode] = useState('id');
  const [autoRetry, setAutoRetry] = useState(true);
  const [timeoutSec, setTimeoutSec] = useState<number>(90);
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notifPermission, setNotifPermission] = useState<string>('default');

  const [tasks, setTasks] = useState<VerificationTask[]>([]);
  const [statusMessage, setStatusMessage] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const abortControllers = useRef<Map<string, AbortController>>(new Map());
  const sessionBlacklistRef = useRef<Set<string>>(new Set());

  // Hydrate key, proxy URL, and URL query params (?service=&country=) on mount
  useEffect(() => {
    try {
      const savedKey = window.localStorage.getItem(STORAGE_KEY_API);
      if (savedKey) setApiKey(savedKey);
      const savedProxy = window.localStorage.getItem(STORAGE_KEY_PROXY);
      // Migrate stale localhost:8787 default to same-origin built-in proxy
      if (savedProxy && savedProxy !== 'http://127.0.0.1:8787') {
        setProxyUrl(savedProxy);
      } else if (savedProxy === 'http://127.0.0.1:8787') {
        window.localStorage.removeItem(STORAGE_KEY_PROXY);
      }
    } catch {
      // Ignore storage restrictions
    }

    if ('Notification' in window) {
      setNotifPermission(Notification.permission);
    }

    const params = new URLSearchParams(window.location.search);
    const svcParam = params.get('service');
    if (svcParam) {
      const found = resolveService(svcParam);
      if (found) {
        setServiceSlug(found.slug);
        setServiceInput(found.name);
      }
    }
    const countryParam = params.get('country')?.toLowerCase();
    if (countryParam && COUNTRY_BY_CODE.has(countryParam)) {
      setCountryCode(countryParam);
      setAutoCheapest(false);
    }

    return () => {
      for (const ctrl of abortControllers.current.values()) {
        ctrl.abort();
      }
    };
  }, []);

  // Automatically query live balance when API key is pasted/typed (debounced) or loaded from localStorage
  useEffect(() => {
    if (demoMode) return;
    const trimmed = apiKey.trim();
    if (trimmed.length < 8) {
      setBalanceUsd(null);
      return;
    }
    const timer = window.setTimeout(() => {
      void fetchBalance(trimmed);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [apiKey, demoMode, proxyUrl]);

  const currentService = useMemo(
    () => SERVICES.find((s) => s.slug === serviceSlug) ?? SERVICES[0]!,
    [serviceSlug]
  );

  const serviceQuotes: PriceQuote[] = useMemo(
    () => initialSnapshot.quotesByService[currentService.slug] ?? [],
    [initialSnapshot, currentService.slug]
  );

  const persistApiKey = (val: string) => {
    setApiKey(val);
    setBalanceError(null);
    try {
      if (val.trim()) {
        window.localStorage.setItem(STORAGE_KEY_API, val.trim());
      } else {
        window.localStorage.removeItem(STORAGE_KEY_API);
      }
    } catch {
      // Ignore
    }
  };

  const handleClearKey = () => {
    setApiKey('');
    setBalanceUsd(null);
    setBalanceError(null);
    try {
      window.localStorage.removeItem(STORAGE_KEY_API);
    } catch {
      // Ignore
    }
    setStatusMessage('Local API key cleared from browser storage.');
  };

  const fetchBalance = async (keyOverride?: string) => {
    const targetKey = (keyOverride ?? apiKey).trim();
    if (demoMode) {
      setBalanceUsd(12.5);
      setBalanceError(null);
      return;
    }
    if (!targetKey) {
      setBalanceError('Enter your Grizzly SMS API key first.');
      return;
    }
    setCheckingBalance(true);
    setBalanceError(null);
    try {
      const base = proxyUrl.replace(/\/$/, '');
      const res = await fetch(`${base}/api/proxy/balance`, {
        headers: { 'X-Provider-Key': targetKey },
      });
      const data = (await res.json()) as { balanceUsd?: number; message?: string };
      if (!res.ok) {
        throw new Error(data.message || `HTTP ${res.status}`);
      }
      setBalanceUsd(data.balanceUsd ?? 0);
      setStatusMessage(`Balance verified: $${(data.balanceUsd ?? 0).toFixed(2)} USD`);
    } catch (err) {
      setBalanceUsd(null);
      setBalanceError(
        err instanceof Error
          ? err.message
          : 'Could not reach proxy worker. Switch on Simulation Mode to test offline.'
      );
    } finally {
      setCheckingBalance(false);
    }
  };

  const requestNotifPermission = async () => {
    if (!('Notification' in window)) return;
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
  };

  const updateTask = (localId: string, updater: (t: VerificationTask) => VerificationTask) => {
    setTasks((prev) => prev.map((t) => (t.localId === localId ? updater(t) : t)));
  };

  const reportAnonymousTelemetry = (payload: {
    service: string;
    country: string;
    outcome: 'SUCCESS' | 'TIMEOUT' | 'CANCELED';
    latency_sec: number;
    price_usd: number;
  }) => {
    if (demoMode) return;
    fetch(`${proxyUrl.replace(/\/$/, '')}/api/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'grizzly',
        ...payload,
        ts: Math.floor(Date.now() / 1000),
      }),
    }).catch(() => {
      // Telemetry is strictly best-effort and anonymous
    });
  };

  const handleManualAction = async (task: VerificationTask, action: 'COMPLETE' | 'CANCEL') => {
    const ctrl = abortControllers.current.get(task.localId);
    ctrl?.abort();

    if (!task.isDemo && task.activationId && apiKey.trim()) {
      try {
        await fetch(`${proxyUrl.replace(/\/$/, '')}/api/proxy/status/${task.activationId}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Provider-Key': apiKey.trim(),
          },
          body: JSON.stringify({ action }),
        });
      } catch {
        // Surface state change locally regardless
      }
    }

    updateTask(task.localId, (t) => ({
      ...t,
      status: action === 'COMPLETE' ? 'COMPLETED' : 'CANCELED',
      remainingSec: 0,
    }));
    setStatusMessage(
      action === 'COMPLETE'
        ? `Activation ${task.activationId ?? ''} marked complete.`
        : `Activation ${task.activationId ?? ''} canceled & refunded.`
    );
  };

  const runSimulationTask = async (
    localId: string,
    candidates: PriceQuote[],
    effectiveTimeout: number,
    maxAttempts: number,
    signal: AbortSignal
  ) => {
    const first = candidates[0] ?? {
      provider: 'grizzly' as const,
      service: currentService.slug,
      countryCode: 'id',
      countryName: 'Indonesia',
      priceUsd: 0.18,
      stock: 420,
    };

    const sleep = (ms: number) =>
      new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, ms);
        signal.addEventListener(
          'abort',
          () => {
            window.clearTimeout(timer);
            reject(new Error('ABORTED'));
          },
          { once: true }
        );
      });

    try {
      await sleep(500);
      const demoActId = String(Math.floor(100000 + Math.random() * 899999));
      const demoPhone = `${COUNTRY_BY_CODE.get(first.countryCode)?.dialCode ?? '+62'}812${demoActId}`;

      updateTask(localId, (t) => ({
        ...t,
        activationId: demoActId,
        phoneNumber: demoPhone,
        countryCode: first.countryCode,
        countryName: first.countryName,
        costUsd: first.priceUsd,
        status: 'POLLING',
        remainingSec: effectiveTimeout,
      }));

      // Countdown for 5 seconds then deliver simulated OTP
      for (let i = 1; i <= 5; i++) {
        await sleep(1000);
        updateTask(localId, (t) => ({
          ...t,
          remainingSec: Math.max(0, effectiveTimeout - i),
        }));
      }

      const demoCode = String(Math.floor(100000 + Math.random() * 899999));
      const rawSms = `Your ${currentService.name} verification code is ${demoCode}. Valid for 10 minutes.`;

      updateTask(localId, (t) => ({
        ...t,
        status: 'RECEIVED',
        code: extractOtpCode(rawSms) ?? demoCode,
        rawSms,
        remainingSec: 0,
      }));
      if (soundEnabled) playOtpChime();
      notifyBrowserOtp(currentService.name, demoCode);
      setStatusMessage(`OTP code ${demoCode} received for ${currentService.name}.`);
    } catch {
      // Aborted by manual cancel
    }
  };

  const runLiveTask = async (
    localId: string,
    candidates: PriceQuote[],
    effectiveTimeout: number,
    maxAttempts: number,
    maxPriceNum: number | undefined,
    signal: AbortSignal
  ) => {
    const base = proxyUrl.replace(/\/$/, '');
    const key = apiKey.trim();
    const sleep = (ms: number) =>
      new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, ms);
        signal.addEventListener(
          'abort',
          () => {
            window.clearTimeout(timer);
            reject(new Error('ABORTED'));
          },
          { once: true }
        );
      });

    let attempt = 0;

    for (const candidate of candidates) {
      if (signal.aborted || attempt >= maxAttempts) break;
      const blKey = `${candidate.provider}:${candidate.countryCode}`;
      if (sessionBlacklistRef.current.has(blKey)) continue;

      attempt += 1;
      updateTask(localId, (t) => ({
        ...t,
        attempt,
        countryCode: candidate.countryCode,
        countryName: candidate.countryName,
        costUsd: candidate.priceUsd,
        status: attempt === 1 ? 'ACQUIRING' : 'ROTATING',
        remainingSec: effectiveTimeout,
      }));

      let actData: {
        activationId?: string;
        phoneNumber?: string;
        cost?: number;
        error?: string;
        message?: string;
      };

      try {
        const res = await fetch(`${base}/api/proxy/number`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Provider-Key': key,
          },
          body: JSON.stringify({
            service: currentService.slug,
            country: candidate.countryCode,
            maxPrice: maxPriceNum,
          }),
          signal,
        });
        actData = await res.json();

        if (!res.ok) {
          // Hard circuit breaker on fatal errors
          if (
            actData.error === 'NO_BALANCE' ||
            actData.error === 'BAD_KEY' ||
            actData.error === 'BANNED' ||
            actData.error === 'RATE_LIMITED'
          ) {
            updateTask(localId, (t) => ({
              ...t,
              status: 'ERROR',
              errorMessage: actData.message || actData.error,
            }));
            return;
          }
          if (actData.error === 'NO_NUMBERS') {
            sessionBlacklistRef.current.add(blKey);
            updateTask(localId, (t) => ({
              ...t,
              blacklisted: [...sessionBlacklistRef.current],
            }));
            continue;
          }
          throw new Error(actData.message || `Upstream HTTP ${res.status}`);
        }
      } catch (err) {
        if (signal.aborted) return;
        updateTask(localId, (t) => ({
          ...t,
          status: 'ERROR',
          errorMessage: err instanceof Error ? err.message : String(err),
        }));
        return;
      }

      const activationId = actData.activationId!;
      const phoneNumber = actData.phoneNumber!;
      const startMs = Date.now();
      const deadlineMs = startMs + effectiveTimeout * 1000;

      updateTask(localId, (t) => ({
        ...t,
        activationId,
        phoneNumber,
        costUsd: actData.cost && actData.cost > 0 ? actData.cost : candidate.priceUsd,
        status: 'POLLING',
        remainingSec: effectiveTimeout,
      }));

      // Poll loop every 4 seconds with 1-second UI countdown tick
      let lastPollMs = 0;
      let received = false;

      while (!signal.aborted) {
        const now = Date.now();
        const remaining = Math.max(0, Math.ceil((deadlineMs - now) / 1000));
        updateTask(localId, (t) => ({ ...t, remainingSec: remaining }));

        if (now - lastPollMs >= 4000) {
          lastPollMs = now;
          try {
            const stRes = await fetch(`${base}/api/proxy/status/${activationId}`, {
              headers: { 'X-Provider-Key': key },
              signal,
            });
            const stData = (await stRes.json()) as {
              state?: 'WAITING' | 'RECEIVED' | 'CANCELED';
              code?: string;
              rawText?: string;
            };

            if (stData.state === 'RECEIVED') {
              // Auto-complete (status=6)
              await fetch(`${base}/api/proxy/status/${activationId}`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  'X-Provider-Key': key,
                },
                body: JSON.stringify({ action: 'COMPLETE' }),
              }).catch(() => {});

              const extracted = stData.code || extractOtpCode(stData.rawText ?? '') || stData.rawText;
              updateTask(localId, (t) => ({
                ...t,
                status: 'RECEIVED',
                code: extracted,
                rawSms: stData.rawText,
                remainingSec: 0,
              }));
              reportAnonymousTelemetry({
                service: currentService.slug,
                country: candidate.countryCode,
                outcome: 'SUCCESS',
                latency_sec: Math.round((Date.now() - startMs) / 1000),
                price_usd: candidate.priceUsd,
              });
              if (soundEnabled) playOtpChime();
              if (extracted) notifyBrowserOtp(currentService.name, extracted);
              setStatusMessage(`OTP code ${extracted} received for ${currentService.name}.`);
              received = true;
              break;
            }

            if (stData.state === 'CANCELED') {
              break;
            }
          } catch {
            if (signal.aborted) return;
          }
        }

        if (now >= deadlineMs) {
          // Timeout reached -> Auto-cancel (status=8) to refund balance, blacklist & rotate
          await fetch(`${base}/api/proxy/status/${activationId}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Provider-Key': key,
            },
            body: JSON.stringify({ action: 'CANCEL' }),
          }).catch(() => {});

          sessionBlacklistRef.current.add(blKey);
          reportAnonymousTelemetry({
            service: currentService.slug,
            country: candidate.countryCode,
            outcome: 'TIMEOUT',
            latency_sec: effectiveTimeout,
            price_usd: candidate.priceUsd,
          });
          updateTask(localId, (t) => ({
            ...t,
            blacklisted: [...sessionBlacklistRef.current],
          }));
          break;
        }

        try {
          await sleep(1000);
        } catch {
          return;
        }
      }

      if (received || signal.aborted) return;
    }

    if (!signal.aborted) {
      updateTask(localId, (t) => ({
        ...t,
        status: 'ERROR',
        remainingSec: 0,
        errorMessage: `Auto-retry exhausted after ${attempt}/${maxAttempts} attempts (circuit-breaker active to protect key standing).`,
      }));
    }
  };

  const handleStartVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!demoMode && !apiKey.trim()) {
      setFormError('Please enter your Grizzly SMS API Key (or toggle Simulation Mode to try offline).');
      return;
    }

    const effectiveTimeout = clampTimeoutSec(timeoutSec);
    const maxAttempts = autoRetry ? MAX_RETRY_ATTEMPTS_CAP : 1;
    const maxPriceNum = maxPrice.trim() ? Number.parseFloat(maxPrice) : undefined;

    if (maxPriceNum !== undefined && (!Number.isFinite(maxPriceNum) || maxPriceNum <= 0)) {
      setFormError('Max price must be a positive USD number.');
      return;
    }

    let candidates: PriceQuote[];
    if (autoCheapest) {
      candidates = serviceQuotes.filter(
        (q) => q.stock > 0 && (maxPriceNum === undefined || q.priceUsd <= maxPriceNum)
      );
    } else {
      const selected = serviceQuotes.find((q) => q.countryCode === countryCode);
      const rest = autoRetry
        ? serviceQuotes.filter(
            (q) =>
              q.countryCode !== countryCode &&
              q.stock > 0 &&
              (maxPriceNum === undefined || q.priceUsd <= maxPriceNum)
          )
        : [];
      const fallbackCountry = COUNTRY_BY_CODE.get(countryCode);
      candidates = [
        selected ?? {
          provider: 'grizzly',
          service: currentService.slug,
          countryCode,
          countryName: fallbackCountry?.name ?? countryCode.toUpperCase(),
          priceUsd: currentService.baselineUsd,
          stock: 100,
        },
        ...rest,
      ];
    }

    if (candidates.length === 0) {
      setFormError('No in-stock countries match your maxPrice constraint.');
      return;
    }

    const localId = `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const ctrl = new AbortController();
    abortControllers.current.set(localId, ctrl);

    const initialCandidate = candidates[0]!;
    const newTask: VerificationTask = {
      localId,
      serviceSlug: currentService.slug,
      serviceName: currentService.name,
      countryCode: initialCandidate.countryCode,
      countryName: initialCandidate.countryName,
      costUsd: initialCandidate.priceUsd,
      status: 'ACQUIRING',
      attempt: 1,
      maxAttempts,
      timeoutSec: effectiveTimeout,
      remainingSec: effectiveTimeout,
      blacklisted: [...sessionBlacklistRef.current],
      startedAt: Date.now(),
      isDemo: demoMode,
    };

    setTasks((prev) => [newTask, ...prev]);

    if (demoMode) {
      await runSimulationTask(localId, candidates, effectiveTimeout, maxAttempts, ctrl.signal);
    } else {
      await runLiveTask(
        localId,
        candidates,
        effectiveTimeout,
        maxAttempts,
        maxPriceNum,
        ctrl.signal
      );
    }
  };

  return (
    <div className="space-y-6">
      {/* Persistent Zero-Trust & Open-Source Disclosure Banner (PRD Section 3.1) */}
      <aside
        aria-label="Security and Transparency Disclosure"
        className="flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center"
        style={{
          borderColor: 'color-mix(in srgb, var(--accent) 40%, var(--border))',
          backgroundColor: 'color-mix(in srgb, var(--accent) 8%, var(--card))',
        }}
      >
        <div className="space-y-0.5 text-sm">
          <p className="font-semibold" style={{ color: 'var(--fg)' }}>
            {zh
              ? '开源可审计 · API Key 仅存本地不落盘'
              : 'Open-source & auditable · Zero-Trust BYOK Architecture'}
          </p>
          <p className="text-xs sm:text-sm" style={{ color: 'var(--muted)' }}>
            {zh
              ? '您的 API Key 仅保存在本地浏览器 localStorage，服务端绝不落盘或打印日志。工具永久免费，仅通过官方 ref_id 获取平台分成，不增加您的任何费用。'
              : 'Your API Key stays strictly in browser localStorage and is never logged or persisted server-side. Tool is free forever — funded solely via official partner ref_id attribution at zero extra cost to you.'}
          </p>
        </div>
        <a
          href={GITHUB_REPO_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center justify-center rounded-lg border px-3 py-1.5 text-xs font-semibold no-underline"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--card)', color: 'var(--fg)' }}
        >
          {zh ? '前往 GitHub 审计源码 ↗' : 'Audit Source on GitHub ↗'}
        </a>
      </aside>

      <div role="status" className="visually-hidden">
        {statusMessage}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Config Panel */}
        <section
          aria-labelledby="console-config-heading"
          className="space-y-5 rounded-2xl border p-5 lg:col-span-5"
          style={{ borderColor: 'var(--border)', backgroundColor: 'var(--card)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id="console-config-heading" className="text-lg font-bold">
              {zh ? 'BYOK 接码配置' : 'BYOK Configuration'}
            </h2>
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={demoMode}
                onChange={(e) => {
                  setDemoMode(e.target.checked);
                  if (e.target.checked) {
                    setBalanceUsd(12.5);
                    setBalanceError(null);
                  } else {
                    setBalanceUsd(null);
                  }
                }}
              />
              <span>{zh ? '离线模拟体验' : 'Simulation Mode'}</span>
            </label>
          </div>

          {/* API Key Input Group */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="grizzly-api-key" className="text-sm font-medium">
                Grizzly SMS API Key
              </label>
              {checkingBalance ? (
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-medium"
                  style={{ backgroundColor: 'var(--elevated)', color: 'var(--muted)' }}
                >
                  {zh ? '正在查询余额...' : 'Checking balance...'}
                </span>
              ) : balanceUsd !== null ? (
                <span
                  className="tabular-nums inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)',
                    color: 'var(--accent)',
                  }}
                >
                  <span aria-hidden="true">●</span>
                  {zh ? `可用余额: $${balanceUsd.toFixed(2)} USD` : `Balance: $${balanceUsd.toFixed(2)} USD`}
                </span>
              ) : null}
            </div>

            <div className="flex gap-2">
              <input
                id="grizzly-api-key"
                name="api_key"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => persistApiKey(e.target.value)}
                onBlur={() => {
                  if (apiKey.trim() && !demoMode) {
                    void fetchBalance(apiKey);
                  }
                }}
                placeholder={demoMode ? 'Disabled in Simulation Mode' : 'Paste your Grizzly SMS API key'}
                disabled={demoMode}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                aria-describedby="api-key-help"
                className="min-h-11 flex-1 rounded-lg border px-3 font-mono text-sm"
                style={{
                  borderColor: balanceError ? 'var(--danger)' : 'var(--border)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--fg)',
                }}
              />
              <button
                type="button"
                aria-pressed={showKey}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                onClick={() => setShowKey((s) => !s)}
                className="min-h-11 cursor-pointer rounded-lg border px-3 text-xs font-medium"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--elevated)', color: 'var(--fg)' }}
              >
                {showKey ? 'Hide' : 'Show'}
              </button>
            </div>

            <div id="api-key-help" className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span style={{ color: 'var(--muted)' }}>
                Need a key?{' '}
                <a
                  href={buildGrizzlyAffiliateUrl('console')}
                  target="_blank"
                  rel="noopener noreferrer sponsored"
                  className="underline"
                  style={{ color: 'var(--accent-2)' }}
                >
                  Get Grizzly SMS Key ↗
                </a>
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void fetchBalance()}
                  disabled={checkingBalance}
                  className="cursor-pointer underline"
                  style={{ color: 'var(--accent)' }}
                >
                  {checkingBalance
                    ? zh ? '查询中...' : 'Checking...'
                    : zh ? '查询余额' : 'Check Balance'}
                </button>
                <button
                  type="button"
                  onClick={handleClearKey}
                  className="cursor-pointer underline"
                  style={{ color: 'var(--danger)' }}
                >
                  {zh ? '清除本地 Key' : 'Clear Local Key'}
                </button>
              </div>
            </div>

            {balanceError && (
              <p role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
                {balanceError}
              </p>
            )}
          </div>

          {/* Main Verification Form */}
          <form onSubmit={handleStartVerification} className="space-y-4 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
            {/* Service Picker */}
            <div className="space-y-1.5">
              <label htmlFor="console-service-input" className="block text-sm font-medium">
                {zh ? '选择目标服务' : 'Target Service'}
              </label>
              <input
                id="console-service-input"
                name="service"
                list="otpradar-service-list"
                value={serviceInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setServiceInput(val);
                  const matched = resolveService(val);
                  if (matched) setServiceSlug(matched.slug);
                }}
                placeholder="Search OpenAI, Claude, Discord, Telegram..."
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                className="min-h-11 w-full rounded-lg border px-3 text-sm"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)', color: 'var(--fg)' }}
              />
              <datalist id="otpradar-service-list">
                {SERVICES.map((svc) => (
                  <option key={svc.slug} value={svc.name}>
                    {svc.category}
                  </option>
                ))}
              </datalist>
              <p className="text-xs" style={{ color: 'var(--muted)' }}>
                Mapped automatically: <strong>{currentService.name}</strong> (provider code hidden &amp;
                managed by Core Engine)
              </p>
            </div>

            {/* Country Mode */}
            <fieldset className="space-y-2 rounded-xl border p-3.5" style={{ borderColor: 'var(--border)' }}>
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>
                {zh ? '国家路由策略' : 'Country Routing'}
              </legend>

              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={autoCheapest}
                  onChange={(e) => setAutoCheapest(e.target.checked)}
                />
                <span>{zh ? '自动选当前最低价有货国家' : 'Auto-select cheapest in-stock country'}</span>
              </label>

              {!autoCheapest && (
                <div className="pt-1">
                  <label htmlFor="console-country" className="mb-1 block text-xs font-medium">
                    Manual Country Selection
                  </label>
                  <select
                    id="console-country"
                    name="country"
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                    className="min-h-11 w-full rounded-lg border px-3 text-sm"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  >
                    {COUNTRIES.map((c) => {
                      const quote = serviceQuotes.find((q) => q.countryCode === c.code);
                      return (
                        <option key={c.code} value={c.code}>
                          {c.flag} {c.name} ({c.dialCode})
                          {quote ? ` — $${quote.priceUsd.toFixed(2)} (${quote.stock} pcs)` : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}
            </fieldset>

            {/* Auto-Retry & Circuit Breaker Controls */}
            <fieldset className="space-y-3 rounded-xl border p-3.5" style={{ borderColor: 'var(--border)' }}>
              <legend className="px-1 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>
                {zh ? '自动换号与防封保护' : 'Auto-Retry & Safeguards'}
              </legend>

              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={autoRetry}
                  onChange={(e) => setAutoRetry(e.target.checked)}
                />
                <span>
                  {zh
                    ? '超时自动取消退款并顺位换国（最多 3 次）'
                    : 'Auto-cancel & rotate country on timeout (max 3 attempts)'}
                </span>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="console-timeout" className="mb-1 block text-xs font-medium">
                    Timeout Threshold
                  </label>
                  <select
                    id="console-timeout"
                    name="timeout_sec"
                    value={timeoutSec}
                    onChange={(e) => setTimeoutSec(Number(e.target.value))}
                    className="min-h-10 w-full rounded-lg border px-2.5 text-sm"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  >
                    <option value={60}>60 seconds (min safe)</option>
                    <option value={90}>90 seconds (recommended)</option>
                    <option value={120}>120 seconds</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="console-max-price" className="mb-1 block text-xs font-medium">
                    Max Price (USD)
                  </label>
                  <input
                    id="console-max-price"
                    name="max_price"
                    type="text"
                    inputMode="decimal"
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder="e.g. 0.40"
                    className="min-h-10 w-full rounded-lg border px-3 text-sm tabular-nums"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={soundEnabled}
                    onChange={(e) => setSoundEnabled(e.target.checked)}
                  />
                  <span>Chime on OTP</span>
                </label>

                {notifPermission !== 'granted' && (
                  <button
                    type="button"
                    onClick={requestNotifPermission}
                    className="cursor-pointer underline"
                    style={{ color: 'var(--accent-2)' }}
                  >
                    Enable Desktop Notifications
                  </button>
                )}
              </div>
            </fieldset>

            {/* Collapsible Worker Endpoint Override */}
            {!demoMode && (
              <details className="text-xs" style={{ color: 'var(--muted)' }}>
                <summary className="cursor-pointer font-medium">
                  Advanced: Edge Proxy Endpoint
                </summary>
                <div className="mt-2">
                  <label htmlFor="worker-proxy-url" className="mb-1 block">
                    {zh ? '边缘代理地址（留空默认走当前站点同源 /api/proxy）' : 'Cloudflare Worker URL (leave blank for same-origin /api/proxy)'}
                  </label>
                  <input
                    id="worker-proxy-url"
                    type="text"
                    value={proxyUrl}
                    placeholder="Same-origin (/api/proxy)"
                    onChange={(e) => {
                      setProxyUrl(e.target.value);
                      try {
                        window.localStorage.setItem(STORAGE_KEY_PROXY, e.target.value);
                      } catch {
                        // ignore
                      }
                    }}
                    className="min-h-9 w-full rounded-lg border px-2.5 font-mono text-xs"
                    style={{
                      borderColor: 'var(--border)',
                      backgroundColor: 'var(--bg)',
                      color: 'var(--fg)',
                    }}
                  />
                </div>
              </details>
            )}

            {formError && (
              <p role="alert" className="text-sm font-medium" style={{ color: 'var(--danger)' }}>
                {formError}
              </p>
            )}

            <button
              type="submit"
              className="min-h-12 w-full cursor-pointer rounded-xl px-4 text-sm font-bold text-slate-950 transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {demoMode
                ? zh
                  ? `模拟极速接码（${currentService.name}）`
                  : `Simulate Rapid OTP for ${currentService.name}`
                : zh
                  ? `立即取号并监听验证码（${currentService.name}）`
                  : `Acquire Number & Listen (${currentService.name})`}
            </button>
          </form>
        </section>

        {/* Right Active Task Cards Panel */}
        <section
          aria-labelledby="console-tasks-heading"
          className="space-y-4 lg:col-span-7"
        >
          <div className="flex items-center justify-between">
            <h2 id="console-tasks-heading" className="text-lg font-bold">
              {zh ? `当前接码任务 (${tasks.length})` : `Active Verification Tasks (${tasks.length})`}
            </h2>
            {sessionBlacklistRef.current.size > 0 && (
              <button
                type="button"
                onClick={() => {
                  sessionBlacklistRef.current.clear();
                  setStatusMessage('Session country blacklist cleared.');
                }}
                className="cursor-pointer text-xs underline"
                style={{ color: 'var(--muted)' }}
              >
                Clear Blacklist ({sessionBlacklistRef.current.size})
              </button>
            )}
          </div>

          {tasks.length === 0 ? (
            <div
              className="flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed p-8 text-center"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--card)' }}
            >
              <p className="text-base font-semibold">
                {zh ? '暂无进行中的接码任务' : 'No active verifications yet'}
              </p>
              <p className="mt-1 max-w-md text-sm" style={{ color: 'var(--muted)' }}>
                {zh
                  ? '在左侧填入 Grizzly SMS API Key（或勾选「离线模拟体验」），点击开始取号即可自动轮询、响铃提示并提取验证码，超时自动退款换国。'
                  : 'Paste your Grizzly SMS API key (or flip on Simulation Mode) and launch a task. Numbers auto-poll every 4s, extract OTP codes with audio + desktop alerts, and auto-refund + rotate countries on timeout.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {tasks.map((task) => {
                const progressPct =
                  task.timeoutSec > 0
                    ? Math.round((task.remainingSec / task.timeoutSec) * 100)
                    : 0;
                const cInfo = COUNTRY_BY_CODE.get(task.countryCode);
                const isRunning =
                  task.status === 'ACQUIRING' ||
                  task.status === 'POLLING' ||
                  task.status === 'ROTATING';

                return (
                  <article
                    key={task.localId}
                    className="space-y-4 rounded-2xl border p-5"
                    style={{
                      borderColor:
                        task.status === 'RECEIVED' || task.status === 'COMPLETED'
                          ? 'var(--accent)'
                          : task.status === 'ERROR'
                            ? 'var(--danger)'
                            : 'var(--border)',
                      backgroundColor: 'var(--card)',
                    }}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-bold">{task.serviceName}</h3>
                          <span
                            className="rounded-md px-2 py-0.5 text-xs font-medium"
                            style={{ backgroundColor: 'var(--elevated)', color: 'var(--fg)' }}
                          >
                            {cInfo?.flag ?? '🌐'} {task.countryName} · ${task.costUsd.toFixed(2)}
                          </span>
                          <span
                            className="rounded-md px-2 py-0.5 text-xs font-medium tabular-nums"
                            style={{ backgroundColor: 'var(--elevated)', color: 'var(--muted)' }}
                          >
                            Attempt {task.attempt}/{task.maxAttempts}
                          </span>
                          {task.isDemo && (
                            <span
                              className="rounded-md px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'color-mix(in srgb, var(--accent-2) 18%, transparent)',
                                color: 'var(--accent-2)',
                              }}
                            >
                              DEMO
                            </span>
                          )}
                        </div>
                        {task.activationId && (
                          <p className="mt-0.5 font-mono text-xs" style={{ color: 'var(--muted)' }}>
                            ID: {task.activationId}
                          </p>
                        )}
                      </div>

                      <span
                        className="rounded-full px-2.5 py-1 text-xs font-bold uppercase"
                        style={{
                          backgroundColor:
                            task.status === 'RECEIVED' || task.status === 'COMPLETED'
                              ? 'color-mix(in srgb, var(--accent) 18%, transparent)'
                              : task.status === 'ERROR'
                                ? 'color-mix(in srgb, var(--danger) 18%, transparent)'
                                : 'color-mix(in srgb, var(--accent-2) 16%, transparent)',
                          color:
                            task.status === 'RECEIVED' || task.status === 'COMPLETED'
                              ? 'var(--accent)'
                              : task.status === 'ERROR'
                                ? 'var(--danger)'
                                : 'var(--accent-2)',
                        }}
                      >
                        {task.status}
                      </span>
                    </div>

                    {/* Phone Number Row */}
                    {task.phoneNumber && (
                      <div
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
                        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                      >
                        <div>
                          <div className="text-[11px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                            Virtual Phone Number
                          </div>
                          <div className="tabular-nums font-mono text-lg font-bold sm:text-xl">
                            {task.phoneNumber}
                          </div>
                        </div>
                        <CopyButton
                          text={task.phoneNumber}
                          label="Copy Number"
                          ariaLabel={`Copy phone number ${task.phoneNumber}`}
                        />
                      </div>
                    )}

                    {/* Countdown Progress Bar */}
                    {isRunning && (
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                          <span>
                            {task.status === 'ROTATING'
                              ? 'Timeout reached — refunded & rotating country...'
                              : 'Listening for incoming SMS OTP...'}
                          </span>
                          <span className="font-mono font-semibold" style={{ color: 'var(--fg)' }}>
                            {task.remainingSec}s left
                          </span>
                        </div>
                        <div
                          role="progressbar"
                          aria-valuenow={task.remainingSec}
                          aria-valuemin={0}
                          aria-valuemax={task.timeoutSec}
                          aria-label="OTP countdown timer"
                          className="h-2 w-full overflow-hidden rounded-full"
                          style={{ backgroundColor: 'var(--elevated)' }}
                        >
                          <div
                            className="h-full rounded-full transition-all duration-500"
                            style={{
                              width: `${progressPct}%`,
                              backgroundColor:
                                task.remainingSec < 20 ? 'var(--warn)' : 'var(--accent)',
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {/* Highlighted Enlarged OTP Code Box */}
                    {task.code && (
                      <div
                        className="space-y-3 rounded-xl border p-4"
                        style={{
                          borderColor: 'var(--accent)',
                          backgroundColor: 'color-mix(in srgb, var(--accent) 12%, var(--bg))',
                        }}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div
                              className="text-xs font-semibold uppercase tracking-wider"
                              style={{ color: 'var(--accent)' }}
                            >
                              Extracted OTP Code
                            </div>
                            <div
                              className="tabular-nums font-mono text-3xl font-extrabold tracking-widest sm:text-4xl"
                              style={{ color: 'var(--fg)' }}
                            >
                              {task.code}
                            </div>
                          </div>
                          <CopyButton
                            text={task.code}
                            label="Copy OTP"
                            ariaLabel={`Copy verification code ${task.code}`}
                            className="px-4 py-2 text-sm font-bold"
                          />
                        </div>

                        {task.rawSms && (
                          <details className="text-xs" style={{ color: 'var(--muted)' }}>
                            <summary className="cursor-pointer font-medium">
                              View raw SMS message
                            </summary>
                            <p
                              className="mt-2 rounded-lg border p-2.5 font-mono"
                              style={{
                                borderColor: 'var(--border)',
                                backgroundColor: 'var(--card)',
                                color: 'var(--fg)',
                              }}
                            >
                              {task.rawSms}
                            </p>
                          </details>
                        )}
                      </div>
                    )}

                    {/* Error Message */}
                    {task.errorMessage && (
                      <p role="alert" className="text-sm font-medium" style={{ color: 'var(--danger)' }}>
                        {task.errorMessage}
                      </p>
                    )}

                    {/* Manual Action Buttons */}
                    {(isRunning || task.status === 'RECEIVED') && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {isRunning && (
                          <button
                            type="button"
                            onClick={() => void handleManualAction(task, 'CANCEL')}
                            className="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold"
                            style={{
                              borderColor: 'var(--danger)',
                              color: 'var(--danger)',
                              backgroundColor: 'transparent',
                            }}
                          >
                            Cancel &amp; Refund (status=8)
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleManualAction(task, 'COMPLETE')}
                          className="cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold"
                          style={{
                            borderColor: 'var(--border)',
                            color: 'var(--fg)',
                            backgroundColor: 'var(--elevated)',
                          }}
                        >
                          Mark Complete (status=6)
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
