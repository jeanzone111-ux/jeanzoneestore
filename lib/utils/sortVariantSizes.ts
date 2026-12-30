/**
 * Universal natural size / variant sequence sorter (SSOT).
 * Guarantees sizes are ALWAYS aligned in ascending logical order across
 * Storefront PDP, AI Shopping Assistant cards, and Admin Reporting:
 *   NB -> Months (0-3m, 3-6m, 6-12m, 12-18m) -> Years (1-2y, 2-3y, 3-4y, 4-5y, 5-6y, 7-8y, 9-10y, 11-12y)
 *   -> Alpha (XXS, XS, S, M, L, XL, XXL, 3XL) -> Numeric (16, 18, 20, ..., 36) -> Fallback natural sort.
 */

const ALPHA_ORDER: Record<string, number> = {
  xxxs: 1,
  '3xs': 1,
  xxs: 2,
  '2xs': 2,
  xs: 3,
  s: 4,
  small: 4,
  m: 5,
  medium: 5,
  l: 6,
  large: 6,
  xl: 7,
  xxl: 8,
  '2xl': 8,
  xxxl: 9,
  '3xl': 9,
  '4xl': 10,
  '5xl': 11,
  '6xl': 12,
  free: 20,
  'free size': 20,
  'one size': 21,
  standard: 22,
};

interface ParsedSizeRank {
  tier: number;
  primary: number;
  secondary: number;
  raw: string;
}

function parseSizeRank(label: string): ParsedSizeRank {
  const raw = String(label || '').trim();
  const s = raw.toLowerCase().replace(/\s+/g, ' ');
  // If label is "Size / Color", sort primarily by the size part before "/"
  const sizePart = s.split('/')[0].trim();

  if (!sizePart || sizePart === 'nb' || sizePart === 'newborn' || sizePart === 'new born') {
    return { tier: 0, primary: 0, secondary: 0, raw: s };
  }

  // Months: e.g. "0-3m", "3-6 months", "6m", "12-18m"
  const mRange = sizePart.match(/^(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*(?:m|mo|mos|mon|month|months)\b/);
  if (mRange) {
    return { tier: 1, primary: parseFloat(mRange[1]), secondary: parseFloat(mRange[2]), raw: s };
  }
  const mSingle = sizePart.match(/^(\d+(?:\.\d+)?)\s*(?:m|mo|mos|mon|month|months)\b/);
  if (mSingle) {
    const v = parseFloat(mSingle[1]);
    return { tier: 1, primary: v, secondary: v, raw: s };
  }

  // Years: e.g. "1-2y", "2-3 years", "3-4", "7-8y", "11-12y", "4y"
  const yRange = sizePart.match(/^(\d+(?:\.\d+)?)\s*(?:-|to)\s*(\d+(?:\.\d+)?)\s*(?:y|yr|yrs|year|years)\b/);
  if (yRange) {
    return { tier: 2, primary: parseFloat(yRange[1]), secondary: parseFloat(yRange[2]), raw: s };
  }
  const ySingle = sizePart.match(/^(\d+(?:\.\d+)?)\s*(?:y|yr|yrs|year|years)\b/);
  if (ySingle) {
    const v = parseFloat(ySingle[1]);
    return { tier: 2, primary: v, secondary: v, raw: s };
  }

  // Small bare hyphen range like "3-4" or "5-6" (children's year ranges without "y")
  const bareSmallRange = sizePart.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/);
  if (bareSmallRange) {
    const a = parseFloat(bareSmallRange[1]);
    const b = parseFloat(bareSmallRange[2]);
    if (a <= 16 && b <= 18) {
      return { tier: 2, primary: a, secondary: b, raw: s };
    }
    return { tier: 4, primary: a, secondary: b, raw: s };
  }

  // Alpha sizes (XS, S, M, L, XL, XXL...)
  if (sizePart in ALPHA_ORDER) {
    return { tier: 3, primary: ALPHA_ORDER[sizePart], secondary: 0, raw: s };
  }

  // Numeric sizes / inches (16, 18, 20, 28, 30, 32, 34, 36, "28 in")
  const numMatch = sizePart.match(/^(\d+(?:\.\d+)?)(?:\s*(?:in|inch|inches|cm|mm|uk|us|eu))?$/);
  if (numMatch) {
    const v = parseFloat(numMatch[1]);
    return { tier: 4, primary: v, secondary: v, raw: s };
  }

  return { tier: 5, primary: 0, secondary: 0, raw: s };
}

export function compareSizeLabels(a: string, b: string): number {
  const ra = parseSizeRank(a);
  const rb = parseSizeRank(b);
  if (ra.tier !== rb.tier) return ra.tier - rb.tier;
  if (ra.primary !== rb.primary) return ra.primary - rb.primary;
  if (ra.secondary !== rb.secondary) return ra.secondary - rb.secondary;
  return ra.raw.localeCompare(rb.raw, undefined, { numeric: true, sensitivity: 'base' });
}

export function sortBySizeLabel<T>(items: T[], getLabel: (item: T) => string): T[] {
  return [...items].sort((a, b) => compareSizeLabels(getLabel(a), getLabel(b)));
}
