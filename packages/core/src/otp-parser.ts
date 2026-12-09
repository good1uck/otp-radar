/**
 * Extracts a 4–8 digit OTP verification code from raw SMS text.
 * Supports common formats:
 * - "Your code is 492018"
 * - "G-849201 is your Google verification code"
 * - "123-456" / "123 456"
 * - Bare numeric code "849201"
 */
export function extractOtpCode(rawText: string): string | undefined {
  if (!rawText) return undefined;
  const text = rawText.trim();
  if (!text) return undefined;

  const isLikelyCalendarYear = (token: string) => /^20[2-3]\d$/.test(token);

  // 1. Bare 4-8 digit string
  if (/^\d{4,8}$/.test(text)) {
    return text;
  }

  // 2. Direct assignment delimiter after keyword (e.g., "code is: 55839210", "code: 492018", "OTP is 123456")
  const directAssignMatch = text.match(
    /(?:code|otp|pin|passcode|verification|verify|token|secret)[^\n]{0,30}?(?:\bis\b\s*:?|:)\s*(\d{3}[-\s]\d{3}|\d{4,8})\b/i
  );
  if (directAssignMatch?.[1]) {
    const candidate = directAssignMatch[1].replace(/[-\s]/g, '');
    if (!isLikelyCalendarYear(candidate)) return candidate;
  }

  // 3. Prefixed provider code like G-849201 or WA-123456
  const prefixedMatch = text.match(/\b[A-Z]{1,4}-(\d{4,8})\b/);
  if (prefixedMatch?.[1]) {
    return prefixedMatch[1];
  }

  // 4. Hyphenated 3-3 code like 492-018
  const hyphenMatch = text.match(/\b(\d{3}-\d{3})\b/);
  if (hyphenMatch?.[1]) {
    return hyphenMatch[1].replace('-', '');
  }

  // 5. Context-aware keyword proximity (skipping calendar years when possible)
  const contextualMatches = [
    ...text.matchAll(
      /(?:code|otp|pin|passcode|verification|verify|token|secret)[^\d]{0,20}(\d{3}[-\s]\d{3}|\d{4,8})\b/gi
    ),
  ]
    .map((m) => m[1]!.replace(/[-\s]/g, ''))
    .filter(Boolean);

  const nonYearContextual = contextualMatches.find((t) => !isLikelyCalendarYear(t));
  if (nonYearContextual) return nonYearContextual;

  // 6. Fallback: prefer 6-digit, then any non-year 4-8 digit standalone token
  const allTokens = [...text.matchAll(/(?<!\+)\b(\d{4,8})\b/g)]
    .map((m) => m[1]!)
    .filter(Boolean);
  if (allTokens.length === 0) return undefined;

  const sixDigit = allTokens.find((t) => t.length === 6);
  if (sixDigit) return sixDigit;

  const nonYear = allTokens.find((t) => !isLikelyCalendarYear(t));
  return nonYear ?? allTokens[0];
}
