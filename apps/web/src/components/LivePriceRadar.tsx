import { useEffect, useMemo, useState } from 'react';
import {
  COUNTRY_BY_CODE,
  isBlockedDomesticService,
  searchServices,
  SERVICES,
  type PriceQuote,
  type PriceSnapshot,
  type ServiceDefinition,
} from '@otp-radar/core';
import { API_BASE_URL, buildGrizzlyAffiliateUrl, formatRelativeTime } from '../lib/config';
import { useLang } from '../lib/i18n';

interface LivePriceRadarProps {
  initialSnapshot: PriceSnapshot;
}

type SortKey = 'countryName' | 'priceUsd' | 'stock';
type SortDir = 'ascending' | 'descending';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export default function LivePriceRadar({ initialSnapshot }: LivePriceRadarProps) {
  const [lang] = useLang();
  const zh = lang === 'zh';
  const [snapshot, setSnapshot] = useState<PriceSnapshot>(initialSnapshot);
  const [query, setQuery] = useState('');
  const [selectedSlug, setSelectedSlug] = useState<string>('openai');
  const [sortKey, setSortKey] = useState<SortKey>('priceUsd');
  const [sortDir, setSortDir] = useState<SortDir>('ascending');
  const [statusAnnouncement, setStatusAnnouncement] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  const featuredServices = useMemo(() => SERVICES.filter((s) => s.featured), []);

  // Hydrate live prices from same-origin /api/prices (or configured Worker URL)
  useEffect(() => {
    let cancelled = false;
    setIsRefreshing(true);
    fetch(`${API_BASE_URL.replace(/\/$/, '')}/api/prices`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PriceSnapshot | null) => {
        if (!cancelled && data && data.quotesByService) {
          setSnapshot(data);
        }
      })
      .catch(() => {
        // Silently retain SSR snapshot
      })
      .finally(() => {
        if (!cancelled) setIsRefreshing(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const blockedQuery = useMemo(() => isBlockedDomesticService(query), [query]);

  const matchingServices = useMemo<ServiceDefinition[]>(() => {
    if (!query.trim()) return [];
    return searchServices(query).slice(0, 8);
  }, [query]);

  const activeService = useMemo(
    () => SERVICES.find((s) => s.slug === selectedSlug) ?? SERVICES[0]!,
    [selectedSlug]
  );

  const rawQuotes: PriceQuote[] = snapshot.quotesByService[activeService.slug] ?? [];

  const sortedQuotes = useMemo(() => {
    const factor = sortDir === 'ascending' ? 1 : -1;
    return [...rawQuotes].sort((a, b) => {
      if (sortKey === 'countryName') {
        return factor * collator.compare(a.countryName, b.countryName);
      }
      return factor * (a[sortKey] - b[sortKey]);
    });
  }, [rawQuotes, sortKey, sortDir]);

  const handleSort = (key: SortKey, label: string) => {
    let nextDir: SortDir;
    if (sortKey === key) {
      nextDir = sortDir === 'ascending' ? 'descending' : 'ascending';
    } else {
      nextDir = key === 'stock' ? 'descending' : 'ascending';
    }
    setSortKey(key);
    setSortDir(nextDir);
    setStatusAnnouncement(
      `Sorted ${activeService.name} by ${label}, ${nextDir}, ${sortedQuotes.length} countries`
    );
  };

  const handleSelectService = (slug: string) => {
    setSelectedSlug(slug);
    setQuery('');
    const svc = SERVICES.find((s) => s.slug === slug);
    if (svc) {
      setStatusAnnouncement(`Showing live virtual number prices for ${svc.name}`);
    }
  };

  const cheapestQuote = useMemo(
    () => [...rawQuotes].sort((a, b) => a.priceUsd - b.priceUsd)[0],
    [rawQuotes]
  );

  return (
    <section className="space-y-6">
      {/* Search Bar & Featured Service Chips */}
      <div
        className="rounded-2xl border p-5 sm:p-6"
        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--card)' }}
      >
        <search>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (matchingServices[0]) {
                handleSelectService(matchingServices[0].slug);
              }
            }}
            className="space-y-3"
          >
            <label htmlFor="radar-service-search" className="block text-sm font-semibold">
              {zh
                ? '搜索 50+ 海外服务（OpenAI、Claude、Telegram、Discord、AWS、Stripe…）'
                : 'Search 50+ overseas services (OpenAI, Claude, Telegram, Discord, AWS, Stripe…)'}
            </label>
            <div className="relative flex flex-col gap-2 sm:flex-row">
              <input
                id="radar-service-search"
                name="service"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  zh
                    ? '输入服务名称或代号（如 Claude、OpenAI、Discord、tg）...'
                    : 'Type service name or code (e.g. Claude, OpenAI, Discord, tg)...'
                }
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                className="min-h-12 flex-1 rounded-xl border px-4 text-base"
                style={{
                  borderColor: 'var(--border)',
                  backgroundColor: 'var(--bg)',
                  color: 'var(--fg)',
                }}
              />
              <a
                href={`/console?service=${encodeURIComponent(activeService.slug)}`}
                className="inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-sm font-semibold text-slate-950 no-underline transition-opacity hover:opacity-90"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                {zh ? '在控制台极速接码 →' : 'Rapid Verify in Console →'}
              </a>
            </div>
          </form>

          {blockedQuery && (
            <p className="mt-3 text-sm" style={{ color: 'var(--warn)' }} role="alert">
              {zh
                ? '根据合规政策，OTP-Radar 已屏蔽国内实名制服务与国内号段，请搜索海外开发者、云服务或 AI 工具。'
                : 'Domestic real-name services and regions are excluded by OTP-Radar compliance policy. Please search for international developer, cloud, or AI services.'}
            </p>
          )}

          {matchingServices.length > 0 && (
            <ul
              aria-label="Matching services"
              className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4"
            >
              {matchingServices.map((svc) => (
                <li key={svc.slug}>
                  <button
                    type="button"
                    onClick={() => handleSelectService(svc.slug)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition-colors"
                    style={{
                      borderColor:
                        svc.slug === activeService.slug ? 'var(--accent)' : 'var(--border)',
                      backgroundColor: 'var(--elevated)',
                      color: 'var(--fg)',
                    }}
                  >
                    <span className="font-medium">{svc.name}</span>
                    <span className="text-xs" style={{ color: 'var(--muted)' }}>
                      {svc.category.split(' ')[0]}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </search>

        {/* Hot Service Quick Filters */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
            {zh ? '热门 AI 与开发服务：' : 'Hot AI & Dev:'}
          </span>
          {featuredServices.map((svc) => {
            const active = svc.slug === activeService.slug;
            return (
              <button
                key={svc.slug}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectService(svc.slug)}
                className="cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors"
                style={{
                  borderColor: active ? 'var(--accent)' : 'var(--border)',
                  backgroundColor: active
                    ? 'color-mix(in srgb, var(--accent) 18%, transparent)'
                    : 'var(--bg)',
                  color: active ? 'var(--accent)' : 'var(--fg)',
                }}
              >
                {svc.name}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Service Header Bar */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 id="radar-table-caption" className="text-xl font-bold tracking-tight sm:text-2xl">
              {activeService.name} — {zh ? '实时接码价格与库存' : 'Live Virtual Number Prices'}
            </h2>
            <a
              href={`/price/${activeService.slug}`}
              className="rounded-md border px-2 py-0.5 text-xs font-medium no-underline"
              style={{ borderColor: 'var(--border)', color: 'var(--accent-2)' }}
            >
              {zh ? '独立比价页 ↗' : 'SEO Page ↗'}
            </a>
          </div>
          <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
            {activeService.description}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--muted)' }}>
          {cheapestQuote && (
            <span
              className="tabular-nums rounded-md px-2.5 py-1 font-semibold"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--accent) 15%, transparent)',
                color: 'var(--accent)',
              }}
            >
              Best: ${cheapestQuote.priceUsd.toFixed(2)} ({cheapestQuote.countryName})
            </span>
          )}
          <span>
            {isRefreshing
              ? 'Syncing live prices...'
              : `Updated ${formatRelativeTime(snapshot.updatedAt)}`}
          </span>
        </div>
      </div>

      {/* Screen reader live sort announcement */}
      <div role="status" className="visually-hidden">
        {statusAnnouncement}
      </div>

      {/* Accessible Responsive Sortable Table */}
      <div
        tabIndex={0}
        role="region"
        aria-labelledby="radar-table-caption"
        className="radar-table-wrapper"
      >
        <table className="radar-table">
          <caption className="visually-hidden">
            Real-time virtual phone number pricing and available stock for {activeService.name}
          </caption>
          <thead>
            <tr>
              <th
                scope="col"
                aria-sort={sortKey === 'countryName' ? sortDir : undefined}
              >
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleSort('countryName', 'Country')}
                >
                  <span>{zh ? '国家 / 地区' : 'Country / Region'}</span>
                  <span className="sort-indicator" aria-hidden="true" />
                </button>
              </th>
              <th
                scope="col"
                aria-sort={sortKey === 'priceUsd' ? sortDir : undefined}
              >
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleSort('priceUsd', 'Live Price')}
                >
                  <span>{zh ? '实时单价 (USD)' : 'Live Price (USD)'}</span>
                  <span className="sort-indicator" aria-hidden="true" />
                </button>
              </th>
              <th
                scope="col"
                aria-sort={sortKey === 'stock' ? sortDir : undefined}
              >
                <button
                  type="button"
                  aria-description="Sortable"
                  onClick={() => handleSort('stock', 'Stock')}
                >
                  <span>{zh ? '当前库存' : 'Available Stock'}</span>
                  <span className="sort-indicator" aria-hidden="true" />
                </button>
              </th>
              <th scope="col">{zh ? '平台与更新时间' : 'Provider & Freshness'}</th>
              <th scope="col">{zh ? '操作' : 'Actions'}</th>
            </tr>
          </thead>
          <tbody>
            {sortedQuotes.map((quote, idx) => {
              const cInfo = COUNTRY_BY_CODE.get(quote.countryCode);
              const isCheapest = cheapestQuote && quote.countryCode === cheapestQuote.countryCode;
              return (
                <tr key={`${quote.provider}-${quote.countryCode}`}>
                  <th scope="row" className="font-medium">
                    <div className="flex items-center gap-2.5">
                      <span className="text-lg" aria-hidden="true">
                        {cInfo?.flag ?? '🌐'}
                      </span>
                      <div>
                        <a
                          href={`/price/${activeService.slug}/${quote.countryCode}`}
                          className="font-semibold no-underline hover:underline"
                          style={{ color: 'var(--fg)' }}
                        >
                          {quote.countryName}
                        </a>
                        <div className="text-xs" style={{ color: 'var(--muted)' }}>
                          {quote.countryCode.toUpperCase()} {cInfo?.dialCode ?? ''}
                        </div>
                      </div>
                      {isCheapest && idx === 0 && (
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--accent) 18%, transparent)',
                            color: 'var(--accent)',
                          }}
                        >
                          Cheapest
                        </span>
                      )}
                    </div>
                  </th>

                  <td className="tabular-nums font-mono text-base font-bold">
                    ${quote.priceUsd.toFixed(2)}
                  </td>

                  <td className="tabular-nums">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium"
                      style={{
                        backgroundColor:
                          quote.stock > 200
                            ? 'color-mix(in srgb, var(--accent) 14%, transparent)'
                            : 'color-mix(in srgb, var(--warn) 14%, transparent)',
                        color: quote.stock > 200 ? 'var(--accent)' : 'var(--warn)',
                      }}
                    >
                      <span aria-hidden="true">●</span>
                      {quote.stock.toLocaleString()} pcs
                    </span>
                  </td>

                  <td className="text-xs" style={{ color: 'var(--muted)' }}>
                    <div className="font-medium uppercase" style={{ color: 'var(--fg)' }}>
                      {quote.provider}
                    </div>
                    <div>
                      {quote.sampleCount && quote.sampleCount >= 5 && quote.successRate !== undefined
                        ? `${Math.round(quote.successRate * 100)}% delivery (${quote.avgLatencySec ?? 0}s)`
                        : formatRelativeTime(snapshot.updatedAt)}
                    </div>
                  </td>

                  <td>
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`/console?service=${encodeURIComponent(activeService.slug)}&country=${encodeURIComponent(quote.countryCode)}`}
                        className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-950 no-underline transition-opacity hover:opacity-90"
                        style={{ backgroundColor: 'var(--accent)' }}
                      >
                        {zh ? '控制台极速接码' : 'Console Verify'}
                      </a>
                      <a
                        href={buildGrizzlyAffiliateUrl(activeService.slug, quote.countryCode)}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        className="rounded-lg border px-3 py-1.5 text-xs font-medium no-underline transition-colors"
                        style={{ borderColor: 'var(--border)', color: 'var(--fg)' }}
                      >
                        {zh ? '前往 Grizzly 购买 ↗' : 'Buy on Grizzly ↗'}
                      </a>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
