import type { PriceQuote, ProviderName, SMSProvider } from '../types.js';
import { GrizzlyProvider, type GrizzlyProviderOptions } from './grizzly.js';

export class ProviderRegistry {
  private readonly providers = new Map<ProviderName, SMSProvider>();

  constructor(initialProviders?: SMSProvider[]) {
    if (initialProviders) {
      for (const provider of initialProviders) {
        this.register(provider);
      }
    }
  }

  register(provider: SMSProvider): void {
    this.providers.set(provider.name, provider);
  }

  get(name: ProviderName): SMSProvider | undefined {
    return this.providers.get(name);
  }

  getOrThrow(name: ProviderName): SMSProvider {
    const provider = this.providers.get(name);
    if (!provider) {
      throw new Error(`SMS provider "${name}" is not registered.`);
    }
    return provider;
  }

  list(): SMSProvider[] {
    return [...this.providers.values()];
  }

  /**
   * Aggregates live price quotes across all registered providers, sorted by price (and V1 successRate if preferred).
   */
  async getAggregatedPrices(
    service: string,
    options: {
      country?: string;
      apiKeys?: Partial<Record<ProviderName, string>>;
      preferHighSuccessRate?: boolean;
    } = {}
  ): Promise<PriceQuote[]> {
    const results = await Promise.allSettled(
      this.list().map((p) => p.getPrices(service, options.country, options.apiKeys?.[p.name]))
    );

    const quotes: PriceQuote[] = [];
    for (const r of results) {
      if (r.status === 'fulfilled') {
        quotes.push(...r.value);
      }
    }

    return sortPriceQuotes(quotes, options.preferHighSuccessRate);
  }
}

export function sortPriceQuotes(
  quotes: PriceQuote[],
  preferHighSuccessRate = false
): PriceQuote[] {
  return [...quotes].sort((a, b) => {
    if (preferHighSuccessRate) {
      const rateA = a.sampleCount && a.sampleCount >= 5 ? (a.successRate ?? 0) : -1;
      const rateB = b.sampleCount && b.sampleCount >= 5 ? (b.successRate ?? 0) : -1;
      if (rateA !== rateB) return rateB - rateA;
    }
    return a.priceUsd - b.priceUsd || b.stock - a.stock;
  });
}

export function createDefaultRegistry(
  grizzlyOptions?: GrizzlyProviderOptions
): ProviderRegistry {
  return new ProviderRegistry([new GrizzlyProvider(grizzlyOptions)]);
}
