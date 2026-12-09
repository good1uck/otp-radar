import { generateSeedPriceSnapshot, type PriceSnapshot } from '@otp-radar/core';
import liveSnapshot from '../data/live-snapshot.json';

export function getInitialPriceSnapshot(): PriceSnapshot {
  if (
    liveSnapshot &&
    typeof liveSnapshot === 'object' &&
    'quotesByService' in liveSnapshot &&
    Object.keys(liveSnapshot.quotesByService).length > 0
  ) {
    return liveSnapshot as PriceSnapshot;
  }
  return generateSeedPriceSnapshot();
}
