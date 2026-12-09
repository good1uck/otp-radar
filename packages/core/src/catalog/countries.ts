export interface CountryDefinition {
  code: string; // ISO 3166-1 alpha-2 lowercase (e.g., 'us', 'id')
  name: string;
  dialCode: string;
  grizzlyId: string;
  flag: string;
  tierMultiplier: number; // relative baseline cost multiplier
}

/**
 * Compliance Guard (PRD Section 6):
 * Strictly excludes Chinese domestic phone numbers (+86 / CN / Grizzly ID 3).
 */
const BLOCKED_COUNTRY_TOKENS = new Set(['cn', 'chn', 'china', '3', '+86', '86']);

export function isBlockedCountry(input: string): boolean {
  return BLOCKED_COUNTRY_TOKENS.has(input.trim().toLowerCase());
}

export const COUNTRIES: readonly CountryDefinition[] = [
  { code: 'id', name: 'Indonesia', dialCode: '+62', grizzlyId: '6', flag: '🇮🇩', tierMultiplier: 0.72 },
  { code: 'ph', name: 'Philippines', dialCode: '+63', grizzlyId: '4', flag: '🇵🇭', tierMultiplier: 0.78 },
  { code: 'vn', name: 'Vietnam', dialCode: '+84', grizzlyId: '10', flag: '🇻🇳', tierMultiplier: 0.80 },
  { code: 'in', name: 'India', dialCode: '+91', grizzlyId: '22', flag: '🇮🇳', tierMultiplier: 0.84 },
  { code: 'my', name: 'Malaysia', dialCode: '+60', grizzlyId: '7', flag: '🇲🇾', tierMultiplier: 0.88 },
  { code: 'th', name: 'Thailand', dialCode: '+66', grizzlyId: '52', flag: '🇹🇭', tierMultiplier: 0.90 },
  { code: 'br', name: 'Brazil', dialCode: '+55', grizzlyId: '73', flag: '🇧🇷', tierMultiplier: 0.92 },
  { code: 'co', name: 'Colombia', dialCode: '+57', grizzlyId: '33', flag: '🇨🇴', tierMultiplier: 0.94 },
  { code: 'mx', name: 'Mexico', dialCode: '+52', grizzlyId: '54', flag: '🇲🇽', tierMultiplier: 0.98 },
  { code: 'ro', name: 'Romania', dialCode: '+40', grizzlyId: '32', flag: '🇷🇴', tierMultiplier: 1.05 },
  { code: 'pl', name: 'Poland', dialCode: '+48', grizzlyId: '15', flag: '🇵🇱', tierMultiplier: 1.12 },
  { code: 'gb', name: 'United Kingdom', dialCode: '+44', grizzlyId: '16', flag: '🇬🇧', tierMultiplier: 1.18 },
  { code: 'nl', name: 'Netherlands', dialCode: '+31', grizzlyId: '48', flag: '🇳🇱', tierMultiplier: 1.25 },
  { code: 'de', name: 'Germany', dialCode: '+49', grizzlyId: '43', flag: '🇩🇪', tierMultiplier: 1.32 },
  { code: 'fr', name: 'France', dialCode: '+33', grizzlyId: '78', flag: '🇫🇷', tierMultiplier: 1.28 },
  { code: 'es', name: 'Spain', dialCode: '+34', grizzlyId: '56', flag: '🇪🇸', tierMultiplier: 1.22 },
  { code: 'ca', name: 'Canada', dialCode: '+1', grizzlyId: '36', flag: '🇨🇦', tierMultiplier: 1.30 },
  { code: 'us', name: 'United States', dialCode: '+1', grizzlyId: '187', flag: '🇺🇸', tierMultiplier: 1.48 },
  { code: 'au', name: 'Australia', dialCode: '+61', grizzlyId: '175', flag: '🇦🇺', tierMultiplier: 1.42 },
  { code: 'sg', name: 'Singapore', dialCode: '+65', grizzlyId: '196', flag: '🇸🇬', tierMultiplier: 1.45 },
  { code: 'jp', name: 'Japan', dialCode: '+81', grizzlyId: '182', flag: '🇯🇵', tierMultiplier: 1.55 },
  { code: 'kr', name: 'South Korea', dialCode: '+82', grizzlyId: '190', flag: '🇰🇷', tierMultiplier: 1.50 },
  { code: 'tr', name: 'Turkey', dialCode: '+90', grizzlyId: '62', flag: '🇹🇷', tierMultiplier: 0.96 },
  { code: 'za', name: 'South Africa', dialCode: '+27', grizzlyId: '31', flag: '🇿🇦', tierMultiplier: 0.91 },
] as const;

export const COUNTRY_BY_CODE = new Map<string, CountryDefinition>(
  COUNTRIES.map((c) => [c.code, c])
);

export const COUNTRY_BY_GRIZZLY_ID = new Map<string, CountryDefinition>(
  COUNTRIES.map((c) => [c.grizzlyId, c])
);

export function resolveCountry(input: string): CountryDefinition | undefined {
  const cleaned = input.trim().toLowerCase();
  if (!cleaned || isBlockedCountry(cleaned)) return undefined;

  return (
    COUNTRY_BY_CODE.get(cleaned) ??
    COUNTRY_BY_GRIZZLY_ID.get(cleaned) ??
    COUNTRIES.find((c) => c.name.toLowerCase() === cleaned || c.name.toLowerCase().includes(cleaned))
  );
}

export function getCountryByGrizzlyId(id: string): CountryDefinition | undefined {
  if (isBlockedCountry(id)) return undefined;
  return COUNTRY_BY_GRIZZLY_ID.get(id.trim());
}
