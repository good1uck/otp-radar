import { COUNTRIES } from './catalog/countries.js';
import { SERVICES } from './catalog/services.js';
import type { PriceQuote, PriceSnapshot } from './types.js';

function deterministicHash(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/**
 * Generates a deterministic baseline snapshot for all 50 catalog services across
 * compliance-approved international countries. Used for offline development,
 * initial static SSG rendering, and fallback when KV cache is cold.
 */
export function generateSeedPriceSnapshot(updatedAt = new Date().toISOString()): PriceSnapshot {
  const quotesByService: Record<string, PriceQuote[]> = {};

  for (const svc of SERVICES) {
    const quotes: PriceQuote[] = [];
    for (const country of COUNTRIES) {
      const h = deterministicHash(`${svc.slug}:${country.code}`);
      // Realistic price variation around baselineUsd * country.tierMultiplier
      const jitter = ((h % 19) - 9) * 0.008;
      const rawPrice = Math.max(0.08, svc.baselineUsd * country.tierMultiplier + jitter);
      const priceUsd = Math.round(rawPrice * 100) / 100;
      const stock = 45 + (h % 2400);

      quotes.push({
        provider: 'grizzly',
        service: svc.slug,
        countryCode: country.code,
        countryName: country.name,
        providerCountryId: country.grizzlyId,
        priceUsd,
        stock,
      });
    }

    quotesByService[svc.slug] = quotes.sort((a, b) => a.priceUsd - b.priceUsd || b.stock - a.stock);
  }

  return {
    updatedAt,
    source: 'seed',
    providers: ['grizzly'],
    quotesByService,
  };
}
