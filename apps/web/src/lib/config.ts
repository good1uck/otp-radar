export const SITE_NAME = 'OTP-Radar';
export const SITE_URL = import.meta.env.PUBLIC_SITE_URL || 'https://otp-radar.vercel.app';
export const API_BASE_URL = import.meta.env.PUBLIC_API_BASE_URL || '';
export const GITHUB_REPO_URL =
  import.meta.env.PUBLIC_GITHUB_URL || 'https://github.com/good1uck/otp-radar';
export const AFFILIATE_GRIZZLY_BASE =
  import.meta.env.PUBLIC_AFFILIATE_GRIZZLY_URL ||
  'https://grizzlysms.com/?r=1458269';

export function buildGrizzlyAffiliateUrl(
  serviceSlug?: string,
  countryCode?: string,
  lang: 'en' | 'zh' = 'en'
): string {
  const base =
    lang === 'zh' && AFFILIATE_GRIZZLY_BASE === 'https://grizzlysms.com/?r=1458269'
      ? 'https://grizzlysms.com/cn/?r=1458269'
      : AFFILIATE_GRIZZLY_BASE;
  const url = new URL(base);
  if (serviceSlug) url.searchParams.set('utm_campaign', `price_${serviceSlug}`);
  if (countryCode) url.searchParams.set('utm_content', countryCode);
  url.searchParams.set('utm_source', 'otp-radar');
  return url.toString();
}

export function formatRelativeTime(isoDate: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(isoDate).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return 'Just now';
  if (mins === 1) return '1 min ago';
  if (mins < 60) return `${mins} mins ago`;
  const hrs = Math.floor(mins / 60);
  return hrs === 1 ? '1 hr ago' : `${hrs} hrs ago`;
}
