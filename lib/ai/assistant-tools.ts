import crypto from 'crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { normalizePkPhone } from '@/lib/phone';
import { getSizeGuides } from '@/lib/services/sizeGuides';
import { PostExClient } from '@/lib/postex/client';
import { getLatestPostExStatus } from '@/lib/postex/statusMapper';

export interface AssistantVariantDTO {
  id: string;
  size?: string | null;
  color?: string | null;
  price: number;
  compare_at_price?: number | null;
  stock: number;
  active: boolean;
  image_url?: string | null;
}

export interface AssistantProductDTO {
  id: string;
  name: string;
  slug: string;
  category_name?: string;
  price: number;
  compare_at_price?: number | null;
  stock: number;
  is_preorder?: boolean;
  image_url: string;
  short_description?: string;
  description_snippet?: string;
  sizes: string[];
  colors: string[];
  recommended_variant_id?: string | null;
  variants: AssistantVariantDTO[];
}

export interface AssistantSizeChartDTO {
  name: string;
  unit: string;
  rows: Array<Record<string, string>>;
  image_url?: string;
  highlightedRowIndex?: number | null;
}

export interface AssistantOrderDTO {
  order_number: string;
  status: string;
  fulfillment_status?: string | null;
  live_courier_status?: string | null;
  live_courier_city?: string | null;
  payment_status?: string | null;
  total_amount: number;
  created_at: string;
  tracking_number?: string | null;
  courier_name?: string | null;
  courier_tracking_url?: string | null;
  items_summary?: string[];
  track_url: string;
}

export interface StoreCatalogProfile {
  categories: string[];
  availableSeasons: string[];
  dominantSeason: string | null;
  topSizes: string[];
  allSizes: string[];
  topColors: string[];
  brandsOrTitleTokens: string[];
  materialsOrSpecs: string[];
  outOfStockTitles: string[];
  minPrice: number;
  maxPrice: number;
  saleCount: number;
  activeProductCount: number;
}

export interface ParsedCustomerQuery {
  normalized: string;
  keywords: string[];
  matchedCategory: string | null;
  matchedColor: string | null;
  matchedSpecOrMaterial: string | null;
  age: number | null;
  sizeTokens: string[];
  minBudget: number | null;
  maxBudget: number | null;
  budgetMode: 'under' | 'range' | 'around' | null;
  saleOnly: boolean;
  requestedSeason: string | null;
  wantsRestockInfo: boolean;
}

const BUILTIN_SYNONYMS: Array<[RegExp, string]> = [
  [/\b(frok|froks|frokks|frocks|frokc)\b/gi, 'frock'],
  [/\b(hudi|huddi|hoody|hody|hoodies)\b/gi, 'hoodie'],
  [/\b(jeas|jens|jeen|jeanz|denm)\b/gi, 'jeans'],
  [/\b(traksuit|traksut|track\s*suit|tracksuits|traks)\b/gi, 'tracksuit'],
  [/\b(sweat\s*shirt|swetshirt|swet\s*shirt)\b/gi, 'sweatshirt'],
  [/\b(blk|blak|kala|kali)\b/gi, 'black'],
  [/\b(wht|whit|safed|saafed)\b/gi, 'white'],
  [/\b(blu|neela|neeli)\b/gi, 'blue'],
  [/\b(pnk|gulabi)\b/gi, 'pink'],
  [/\b(rd|laal|lal)\b/gi, 'red'],
  [/\b(grn|hara|sabz)\b/gi, 'green'],
  [/\b(ylw|peela|pila)\b/gi, 'yellow'],
  [/\b(brwn|bhoora)\b/gi, 'brown'],
  [/\b(beta|bety|bete|larka|larke|boy|boys|bacha)\b/gi, 'boys'],
  [/\b(beti|betiya|larki|guriya|girl|girls|bachi)\b/gi, 'girls'],
  [/\b(mard|gents|men|mens|man)\b/gi, 'men'],
  [/\b(ladies|women|womens|woman|aurat)\b/gi, 'women'],
  [/\b(garam|sardi|sardiyan|wintr)\b/gi, 'winter'],
  [/\b(garmi|garmiyan|sumer)\b/gi, 'summer'],
  [/\b(jakt|jaket|jackets)\b/gi, 'jacket'],
  [/\b(pant|pnts|trousr|trouser|trousers|rousrs|rouser|trausr|trowser|pajama|pyjama|sweatpant|sweatpants|bottom|bottoms|jogger|joggers|jogar|jogars|joggr|joger)\b/gi, 'trouser'],
  [/\b(sal|saal|yr|yrs|ye|year|years)\b/gi, 'y'],
  [/\b(months?|mos?|mahine|maheene|mahina)\b/gi, 'm'],
];

const STOP_WORDS = new Set([
  'mera', 'meri', 'mere', 'ka', 'ki', 'ke', 'ko', 'k', 'h', 'hai', 'hain', 'ho', 'he',
  'all', 'article', 'articles', 'dikao', 'dikhao', 'dikha', 'dikhaen', 'show', 'me',
  'kia', 'kya', 'avable', 'available', 'avl', 'please', 'pls', 'plz', 'ji', 'bhai',
  'for', 'chahye', 'chahiye', 'chaye', 'want', 'need', 'the', 'a', 'an', 'in', 'of',
  'with', 'and', 'or', 'color', 'colour', 'size', 'sizes', 'price', 'rate', 'kitne',
  'kitna', 'items', 'item', 'kapray', 'kapre', 'clothes', 'batao', 'bataen', 'mujhe',
  'aur', 'more', 'other', 'options', 'best', 'sellers', 'new', 'arrivals', 'sale',
  'under', 'below', 'max', 'upto', 'budget', 'tak', 'kam', 'range', 'rs', 'pkr', 'se', 'to', 'less', 'than',
  'mei', 'mein', 'mn', 'kro', 'karo', 'krdo', 'kardo', 'only', 'sirf', 'just', 'bhi', 'koii', 'koi', 'kuch', 'wala', 'wali', 'wale',
  'sal', 'saal', 'salk', 'saalk', 'salka', 'saalka',
  'is', 'are', 'am', 'was', 'were', 'be', 'been', 'do', 'does', 'did', 'have', 'has', 'had', 'can', 'could', 'will', 'would', 'you', 'your', 'we', 'our',
  'this', 'that', 'these', 'those', 'they', 'them', 'their', 'thes', 'tthes', 'thse', 'there', 'here', 'any', 'some', 'many', 'much',
  'avail', 'aval', 'availble', 'avaibble', 'avalable', 'avialable', 'avaiable', 'stock', 'instock',
  'ye', 'yeh', 'wo', 'woh', 'sab', 'sub', 'sary', 'saare', 'saaray', 'inmein', 'unmein', 'konsa', 'kaunsa', 'konse', 'kaunse', 'mil', 'milega', 'milenge',
]);

const FUZZY_CATALOG_VOCAB = [
  'trouser', 'sweatpants', 'pants', 'cargo', 'jeans', 'denim', 'tracksuit', 'hoodie',
  'sweatshirt', 'jacket', 'frock', 'shirt', 'shorts', 'sweater', 'boys', 'girls',
  'men', 'women', 'black', 'white', 'blue', 'red', 'pink', 'green', 'yellow', 'brown',
];

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => i);
  for (let j = 1; j <= b.length; j++) {
    let prev = dp[0];
    dp[0] = j;
    for (let i = 1; i <= a.length; i++) {
      const tmp = dp[i];
      dp[i] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[i], dp[i - 1]);
      prev = tmp;
    }
  }
  return dp[a.length];
}

export function applySynonyms(
  rawQuery: string,
  customSynonyms: Array<{ input_text: string; output_text: string }> = []
): string {
  let q = rawQuery.toLowerCase();
  for (const syn of customSynonyms) {
    const target = (syn.output_text || '').trim().toLowerCase();
    if (!target) continue;
    const variants = (syn.input_text || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    for (const v of variants) {
      const escaped = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      q = q.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), target);
    }
  }
  for (const [rx, replacement] of BUILTIN_SYNONYMS) {
    q = q.replace(rx, replacement);
  }
  // Fuzzy typo correction for broken spellings (e.g. "rousrs" -> "trouser", "hodee" -> "hoodie")
  q = q
    .split(/\s+/)
    .map((word) => {
      const clean = word.replace(/[^a-z]/g, '');
      if (clean.length < 4 || STOP_WORDS.has(clean) || FUZZY_CATALOG_VOCAB.includes(clean)) {
        return word;
      }
      let best = word;
      let bestDist = 3;
      for (const vocab of FUZZY_CATALOG_VOCAB) {
        const d = editDistance(clean, vocab);
        if (d < bestDist && d <= (clean.length >= 6 ? 2 : 1)) {
          bestDist = d;
          best = vocab;
        }
      }
      return best;
    })
    .join(' ');
  return q;
}

export interface ParsedSizeIntent {
  age: number | null;
  ages: number[];
  monthsRange: { min: number; max: number } | null;
  sizeTokens: string[];
}

export function extractAgeOrSizeTokens(normalizedQuery: string): ParsedSizeIntent {
  let age: number | null = null;
  const agesSet = new Set<number>();
  let monthsRange: { min: number; max: number } | null = null;

  // 1. MONTHS FIRST (strictly isolated from years & inches: "12-18m", "6-12m", "18 m", "18 months")
  const monthRangeMatch = normalizedQuery.match(/\b(\d{1,2})\s*[-–to]+\s*(\d{1,2})\s*(?:months?|mos?|m)\b/i);
  const monthSingleMatch = !monthRangeMatch
    ? normalizedQuery.match(/\b(\d{1,2})\s*(?:months?|mos?|m)\b/i)
    : null;
  if (monthRangeMatch) {
    const lo = parseInt(monthRangeMatch[1], 10);
    const hi = parseInt(monthRangeMatch[2], 10);
    if (hi <= 36) monthsRange = { min: Math.min(lo, hi), max: Math.max(lo, hi) };
  } else if (monthSingleMatch) {
    const m = parseInt(monthSingleMatch[1], 10);
    if (m >= 0 && m <= 36) monthsRange = { min: m, max: m };
  }

  // Strip month expressions before parsing years/inches so "18 m" NEVER becomes "18 in" or "12-18m" NEVER becomes "12y"!
  const withoutMonths = normalizedQuery
    .replace(/\b\d{1,2}\s*[-–to]+\s*(\d{1,2})\s*(?:months?|mos?|m)\b/gi, ' ')
    .replace(/\b\d{1,2}\s*(?:months?|mos?|m)\b/gi, ' ');

  // 2. YEARS — supports single ("4 y", "10 saal") AND multi-age ("10 aur 9 saal", "6 and 8 years")
  if (!monthsRange) {
    const multiAgeRx = /\b(\d{1,2})\s*(?:aur|and|&|,|ya)\s*(\d{1,2})\s*(?:y|years?|saal|sal|ka|ki|ke)?\b/gi;
    let mMulti: RegExpExecArray | null;
    while ((mMulti = multiAgeRx.exec(withoutMonths)) !== null) {
      const a1 = parseInt(mMulti[1], 10);
      const a2 = parseInt(mMulti[2], 10);
      if (a1 >= 0 && a1 <= 18) agesSet.add(a1);
      if (a2 >= 0 && a2 <= 18) agesSet.add(a2);
    }

    const singleAgeRx = /\b(\d{1,2})\s*(?:-\s*\d{1,2}\s*)?(?:y|ka|ki|ke|size|sa?a?l[a-z]{0,2})\b/gi;
    let mSingle: RegExpExecArray | null;
    while ((mSingle = singleAgeRx.exec(withoutMonths)) !== null) {
      const n = parseInt(mSingle[1], 10);
      if (n >= 0 && n <= 18) agesSet.add(n);
    }

    if (agesSet.size === 0) {
      const bareMatch = withoutMonths.match(/^\s*(\d{1,2})\s*$/);
      if (bareMatch) {
        const n = parseInt(bareMatch[1], 10);
        if (n >= 0 && n <= 18) agesSet.add(n);
      }
    }

    const agesArr = Array.from(agesSet);
    if (agesArr.length > 0) age = agesArr[0];
  }

  // 3. EXPLICIT SIZE TOKENS (year ranges "4-5y", inch/waist "20 in" / "28", alpha "xs".."3xl")
  const sizeTokens: string[] = [];
  if (monthsRange) {
    sizeTokens.push(
      monthsRange.min === monthsRange.max
        ? `${monthsRange.min}m`
        : `${monthsRange.min}-${monthsRange.max}m`
    );
  }
  const rawMatches = withoutMonths.match(
    /\b(\d{1,2}-\d{1,2}y?|\d{2}\s*in\b|\b(?:2[0-9]|3[0-9]|4[0-4])\b|xs|sm|md|lg|xl|xxl|2xl|3xl|small|medium|large)\b/gi
  );
  if (rawMatches) {
    for (const m of rawMatches) {
      const tok = m.toLowerCase().trim();
      if (agesSet.has(Number(tok))) continue;
      // Ignore broad product-title ranges (e.g. "20-34", "2-12y", "1-12y") — real customer sizes span <= 3 units (e.g. "5-6y", "11-12y")!
      const rng = tok.match(/^(\d{1,2})-(\d{1,2})y?$/);
      if (rng && Math.abs(parseInt(rng[2], 10) - parseInt(rng[1], 10)) > 3) continue;
      sizeTokens.push(tok);
    }
  }
  return { age, ages: Array.from(agesSet), monthsRange, sizeTokens };
}

/** Map child age (years) to kids trouser/jeans inch size (20 in – 34 in) when a product uses inch sizing. */
function ageYearsToKidsInch(ageYears: number): number {
  if (ageYears <= 2) return 20;
  if (ageYears <= 4) return 22;
  if (ageYears <= 6) return 24;
  if (ageYears <= 8) return 26;
  if (ageYears <= 10) return 28;
  if (ageYears <= 11) return 30;
  if (ageYears <= 12) return 34;
  return 36;
}

/** Returns match quality score: 0 = no match, 1 = fallback/range-upper match, 2 = exact/preferred match (e.g. 4y -> 4-5y). */
function variantSizeMatchScore(
  sizeStr: string | null | undefined,
  age: number | null,
  sizeTokens: string[],
  monthsRange: { min: number; max: number } | null = null
): number {
  if (!sizeStr) return 0;
  const s = sizeStr.toLowerCase().trim();
  const isMonthSize = /\b\d{1,2}\s*(?:[-–]\s*\d{1,2}\s*)?(?:m|mo|mos|month|months)\b/i.test(s);
  const isInchSize = /\bin\b/i.test(s) || /^(?:1[6-9]|2[0-9]|3[0-9]|4[0-4])$/.test(s);

  // Case A: Customer explicitly asked for MONTHS (e.g. 12-18m, 6-12m, 18 months)
  if (monthsRange) {
    if (isInchSize) return 0; // NEVER mix months with inches!
    if (isMonthSize) {
      const mRange = s.match(/(\d{1,2})\s*[-–to]+\s*(\d{1,2})/);
      if (mRange) {
        const lo = parseInt(mRange[1], 10);
        const hi = parseInt(mRange[2], 10);
        if (monthsRange.min <= hi && monthsRange.max >= lo) return 2;
      }
      const mExact = s.match(/(\d{1,2})/);
      if (mExact) {
        const val = parseInt(mExact[1], 10);
        if (val >= monthsRange.min && val <= monthsRange.max) return 2;
      }
      return 0;
    }
    // 12-18m or 18m can map to 1-2y (12–24 months) as a smart fallback, NEVER to 11-12y!
    if (monthsRange.max >= 12 && monthsRange.min <= 24) {
      const yRange = s.match(/^(\d{1,2})\s*[-–]\s*(\d{1,2})\s*y?$/);
      if (yRange) {
        const loY = parseInt(yRange[1], 10);
        const hiY = parseInt(yRange[2], 10);
        if (loY <= 1 && hiY <= 2) return 1;
      }
    }
    return 0;
  }

  // Case B: Explicit size tokens (e.g. "4-5y", "28 in", "xl")
  if (sizeTokens.length > 0) {
    for (const tok of sizeTokens) {
      const tokIsMonth = /\d\s*m\b/i.test(tok);
      if (isMonthSize !== tokIsMonth) continue;
      if (s === tok) return 2;
      if (s.includes(tok) || tok.includes(s)) return 2;
    }
  }

  // Case C: Customer asked for child AGE in YEARS (e.g. "4 years", "9 years")
  if (age !== null) {
    if (isMonthSize) return age <= 1 ? 1 : 0; // NEVER match 6-12m for 2+ years!
    if (isInchSize) {
      // Smart size-chart mapping for inch-based trousers/jeans (e.g. 9 years -> 28 in)
      const inchNum = parseInt(s.replace(/\D/g, ''), 10);
      const targetInch = ageYearsToKidsInch(age);
      if (inchNum === targetInch) return 2;
      if (Math.abs(inchNum - targetInch) <= 2) return 1;
      return 0;
    }
    const rangeMatch = s.match(/(\d{1,2})\s*[-–to]+\s*(\d{1,2})/);
    if (rangeMatch) {
      const lo = parseInt(rangeMatch[1], 10);
      const hi = parseInt(rangeMatch[2], 10);
      if (hi <= 18 && age >= lo && age <= hi) {
        // Prefer lower-bound match (e.g. for 4 years, "4-5y" scores 2 while "3-4y" scores 1!)
        return lo === age ? 2 : 1;
      }
    }
    const exactMatch = s.match(/\b(\d{1,2})\s*y\b/);
    if (exactMatch && parseInt(exactMatch[1], 10) === age) return 2;
  }

  return 0;
}

function variantMatchesSizeOrAge(
  sizeStr: string | null | undefined,
  age: number | null,
  sizeTokens: string[],
  monthsRange: { min: number; max: number } | null = null
): boolean {
  return variantSizeMatchScore(sizeStr, age, sizeTokens, monthsRange) > 0;
}

const ALPHA_SIZE_ORDER: Record<string, number> = {
  newborn: 0, nb: 0,
  xxs: 1, xs: 2, s: 3, small: 3, m: 4, md: 4, medium: 4,
  l: 5, lg: 5, large: 5, xl: 6, xxl: 7, '2xl': 7, '3xl': 8, '4xl': 9,
};

function sizeSortRank(size?: string | null): number {
  if (!size) return 9999;
  const s = size.toLowerCase().trim();
  if (s in ALPHA_SIZE_ORDER) return ALPHA_SIZE_ORDER[s];
  // Months come before years (e.g. "6-12m" -> 0.5, "12-18m" -> 1.0)
  const monthMatch = s.match(/^(\d+(?:\.\d+)?)\s*(?:-\s*\d+)?\s*m/);
  if (monthMatch) return parseFloat(monthMatch[1]) / 24;
  // Numeric leading size ("2-3y", "3-4", "11-12y", "28", "30 in")
  const numMatch = s.match(/^(\d+(?:\.\d+)?)/);
  if (numMatch) return 10 + parseFloat(numMatch[1]);
  return 5000;
}

/** Formats sizes separated strictly by unit (Months / Years / Inches / Alpha) so "3-6m -> 36" never mixes units. */
export function formatGroupedSizeRange(sizes: string[]): string {
  if (!sizes || sizes.length === 0) return 'Standard';
  const months: string[] = [];
  const years: string[] = [];
  const inches: string[] = [];
  const alpha: string[] = [];
  for (const raw of sizes) {
    const s = raw.trim();
    const low = s.toLowerCase();
    if (!s) continue;
    if (/\d\s*m\b|month/i.test(low)) months.push(s);
    else if (/\d\s*y\b|year|^\d{1,2}\s*[-–]\s*\d{1,2}$/i.test(low) && !/^(?:1[6-9]|2[0-9]|3[0-9]|4[0-4])/.test(low)) years.push(s);
    else if (/\bin\b|^(?:1[6-9]|2[0-9]|3[0-9]|4[0-4])$/i.test(low)) inches.push(s);
    else if (low in ALPHA_SIZE_ORDER) alpha.push(s);
    else years.push(s);
  }
  const rangeStr = (arr: string[], suffix = '') =>
    arr.length === 1 ? `${arr[0]}${suffix}` : `${arr[0]}–${arr[arr.length - 1]}${suffix}`;
  const parts: string[] = [];
  if (months.length > 0) parts.push(`Months: ${rangeStr(months)}`);
  if (years.length > 0) parts.push(`Years: ${rangeStr(years)}`);
  if (inches.length > 0) parts.push(`Inches: ${rangeStr(inches)}`);
  if (alpha.length > 0) parts.push(rangeStr(alpha));
  return parts.join(' · ') || 'Standard';
}

function mapProductRow(row: Record<string, unknown>): AssistantProductDTO {
  const rawImgs = Array.isArray(row.product_images)
    ? (row.product_images as Array<{ url?: string; is_primary?: boolean; sort_order?: number }>)
    : [];
  const sortedImgs = [...rawImgs].sort(
    (a, b) => (b.is_primary ? 1 : 0) - (a.is_primary ? 1 : 0) || (a.sort_order ?? 0) - (b.sort_order ?? 0)
  );
  const imageUrl = sortedImgs[0]?.url || (typeof row.image_url === 'string' ? row.image_url : '') || '';

  const rawVariants = Array.isArray(row.product_variants)
    ? (row.product_variants as Array<Record<string, unknown>>)
    : [];

  // Keep ALL active variants (including stock: 0) so UI can show out-of-stock options struck-through & disabled (like PDP!)
  const variants: AssistantVariantDTO[] = rawVariants
    .filter((v) => v.active !== false && v.is_active !== false)
    .map((v) => ({
      id: String(v.id),
      size: typeof v.size === 'string' ? v.size : typeof v.custom_value === 'string' ? v.custom_value : null,
      color: typeof v.color === 'string' ? v.color : null,
      price: Number(v.price ?? row.price ?? 0),
      compare_at_price:
        v.compare_at_price != null
          ? Number(v.compare_at_price)
          : row.compare_at_price != null
          ? Number(row.compare_at_price)
          : null,
      stock: Math.max(0, Number(v.stock ?? 0)),
      active: true,
      image_url:
        typeof v.image_url === 'string'
          ? v.image_url
          : typeof v.image === 'string'
          ? v.image
          : null,
    }))
    .sort((a, b) => {
      const ra = sizeSortRank(a.size);
      const rb = sizeSortRank(b.size);
      if (ra !== rb) return ra - rb;
      const sa = (a.size || '').localeCompare(b.size || '', undefined, { numeric: true });
      if (sa !== 0) return sa;
      return (a.color || '').localeCompare(b.color || '');
    });

  const sizes = Array.from(new Set(variants.map((v) => v.size).filter(Boolean) as string[]));
  const colors = Array.from(new Set(variants.map((v) => v.color).filter(Boolean) as string[]));

  const variantTotalStock = variants.reduce((sum, v) => sum + v.stock, 0);
  const baseStock = Number(row.stock ?? 0);
  const effectiveStock = rawVariants.length > 0 ? variantTotalStock : baseStock;
  const catObj = row.categories as { name?: string } | null | undefined;
  const cleanText = (val: unknown, maxLen: number): string | undefined => {
    if (typeof val !== 'string' || !val.trim()) return undefined;
    const stripped = val.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return stripped ? stripped.slice(0, maxLen) : undefined;
  };

  return {
    id: String(row.id),
    name: String(row.name || ''),
    slug: String(row.slug || ''),
    category_name: catObj?.name || undefined,
    price: Number(row.price ?? variants[0]?.price ?? 0),
    compare_at_price: row.compare_at_price != null ? Number(row.compare_at_price) : null,
    stock: effectiveStock,
    is_preorder: Boolean(row.is_preorder),
    image_url: imageUrl,
    short_description: cleanText(row.short_description, 180),
    description_snippet: cleanText(row.description, 320),
    sizes,
    colors,
    variants,
  };
}

async function fetchCatalogSnapshotRaw(): Promise<Array<Record<string, unknown>>> {
  const { data, error } = await supabaseAdmin
    .from('products')
    .select('*, product_images(*), product_variants(*), categories!category_id(name, slug)')
    .eq('is_active', true)
    .is('deleted_at', null)
    .order('is_featured', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(150);

  if (error) {
    console.error('[Assistant Search] DB query error:', error);
    throw error;
  }
  return (data || []) as unknown as Array<Record<string, unknown>>;
}

let _catalogMemCache: { rows: Array<Record<string, unknown>>; expiresAt: number } | null = null;
let _profileMemCache: { profile: StoreCatalogProfile; expiresAt: number } | null = null;

export interface StoreOperationsSnapshot {
  shippingMethods: Array<{ name: string; cost: number; estimated_days?: string | null }>;
  shippingZones: Array<{ name: string; cost: number; free_threshold?: number | null; estimated_days?: string | null }>;
  paymentMethods: Array<{ name: string; code: string }>;
  courierPartner: string;
}

let _opsMemCache: { ops: StoreOperationsSnapshot; expiresAt: number } | null = null;

export async function getStoreOperationsSnapshot(): Promise<StoreOperationsSnapshot> {
  const now = Date.now();
  if (_opsMemCache && _opsMemCache.expiresAt > now) {
    return _opsMemCache.ops;
  }

  const [shipRes, zoneRes, payRes, courierRes] = await Promise.all([
    supabaseAdmin
      .from('shipping_methods')
      .select('name, cost, estimated_days')
      .eq('active', true)
      .order('sort_order', { ascending: true }),
    supabaseAdmin
      .from('shipping_zones')
      .select('name, cost, free_threshold, estimated_days')
      .eq('active', true)
      .order('sort_order', { ascending: true }),
    supabaseAdmin
      .from('payment_methods')
      .select('name, code')
      .eq('active', true)
      .order('sort_order', { ascending: true }),
    supabaseAdmin
      .from('store_settings')
      .select('postex_enabled')
      .limit(1)
      .maybeSingle(),
  ]);

  const ops: StoreOperationsSnapshot = {
    shippingMethods: (shipRes.data || []).map((r) => ({
      name: String(r.name || 'Standard Delivery'),
      cost: Number(r.cost ?? 0),
      estimated_days: r.estimated_days ? String(r.estimated_days) : null,
    })),
    shippingZones: (zoneRes.data || []).map((r) => ({
      name: String(r.name || 'Standard Zone'),
      cost: Number(r.cost ?? 0),
      free_threshold: r.free_threshold != null ? Number(r.free_threshold) : null,
      estimated_days: r.estimated_days ? String(r.estimated_days) : null,
    })),
    paymentMethods: (payRes.data || []).map((r) => ({
      name: String(r.name || ''),
      code: String(r.code || ''),
    })),
    courierPartner: (courierRes.data as { postex_enabled?: boolean } | null)?.postex_enabled !== false ? 'PostEx' : 'Standard Courier',
  };

  _opsMemCache = { ops, expiresAt: now + 300_000 };
  return ops;
}

export function invalidateAssistantCatalogCache(): void {
  _catalogMemCache = null;
  _profileMemCache = null;
  _opsMemCache = null;
}

async function getCachedCatalogSnapshot(): Promise<Array<Record<string, unknown>>> {
  const now = Date.now();
  if (_catalogMemCache && _catalogMemCache.expiresAt > now) {
    return _catalogMemCache.rows;
  }
  const rows = await fetchCatalogSnapshotRaw();
  if (rows.length > 0) {
    _catalogMemCache = { rows, expiresAt: now + 300_000 };
  }
  return rows;
}

async function fetchStoreCatalogProfileRaw(): Promise<StoreCatalogProfile> {
  // Derive categories, sizes, colors, price range & sale count strictly from REAL active in-stock products!
  // Empty / out-of-season categories (e.g. Summer with 0 active items) will NEVER be suggested!
  const rows = await getCachedCatalogSnapshot();

  const catCounts = new Map<string, number>();
  const sizeCounts = new Map<string, number>();
  const colorCounts = new Map<string, number>();
  const titleTokenCounts = new Map<string, number>();
  const specCounts = new Map<string, number>();
  const outOfStockTitles: string[] = [];
  let winterCount = 0;
  let summerCount = 0;
  let minPrice = Infinity;
  let maxPrice = 0;
  let saleCount = 0;
  let activeProductCount = 0;

  for (const row of rows) {
    const dto = mapProductRow(row);
    if (!dto.is_preorder && dto.stock <= 0) {
      if (dto.name && outOfStockTitles.length < 25) outOfStockTitles.push(dto.name);
      continue;
    }
    activeProductCount++;

    const nameCat = `${dto.name} ${dto.category_name || ''}`.toLowerCase();
    if (/\b(winter|fleece|hoodie|sweatshirt|sweater|jacket)\b/.test(nameCat)) winterCount++;
    if (/\b(summer|lawn|t-?shirt|shorts|sleeveless)\b/.test(nameCat) && !/\b(winter|fleece)\b/.test(nameCat)) {
      summerCount++;
    }

    // Dynamically extract distinctive title/brand tokens & spec/material terms from live DB (zero hardcoding!)
    const rawTitleWords = dto.name
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !STOP_WORDS.has(w) && !/^\d/.test(w));
    for (const w of new Set(rawTitleWords)) {
      titleTokenCounts.set(w, (titleTokenCounts.get(w) || 0) + 1);
    }

    const specHaystack = `${dto.name} ${typeof row.description === 'string' ? row.description.slice(0, 300) : ''} ${
      Array.isArray(row.tags) ? row.tags.join(' ') : ''
    }`.toLowerCase();
    const specMatches = specHaystack.match(
      /\b(cotton|fleece|denim|linen|silk|wool|leather|velvet|jersey|terry|polyester|nylon|suede|canvas|lawn|khaddar|karandi|chiffon|stretch|waterproof|heavyweight|breathable|wireless|bluetooth|stainless|gold|silver)\b/g
    );
    if (specMatches) {
      for (const sm of new Set(specMatches)) {
        specCounts.set(sm, (specCounts.get(sm) || 0) + 1);
      }
    }

    if (dto.price > 0) {
      if (dto.price < minPrice) minPrice = dto.price;
      if (dto.price > maxPrice) maxPrice = dto.price;
    }
    if (dto.compare_at_price && dto.compare_at_price > dto.price) {
      saleCount++;
    }
    if (dto.category_name && dto.category_name.toLowerCase() !== 'shop') {
      catCounts.set(dto.category_name, (catCounts.get(dto.category_name) || 0) + 1);
    }
    for (const v of dto.variants) {
      if (v.stock <= 0) continue;
      if (v.size) sizeCounts.set(v.size.trim(), (sizeCounts.get(v.size.trim()) || 0) + 1);
      if (v.color) colorCounts.set(v.color.trim(), (colorCounts.get(v.color.trim()) || 0) + 1);
    }
  }

  const availableSeasons: string[] = [];
  if (winterCount > 0) availableSeasons.push('Winter');
  if (summerCount > 0) availableSeasons.push('Summer');

  // Date + Inventory-Weighted dominant season (Oct–Feb favors Winter, Apr–Aug favors Summer, always grounded in real stock!)
  const month = new Date().getMonth() + 1;
  const calendarSeason = month >= 10 || month <= 2 ? 'Winter' : month >= 4 && month <= 8 ? 'Summer' : null;
  let dominantSeason: string | null = null;
  if (availableSeasons.length === 1) {
    dominantSeason = availableSeasons[0];
  } else if (availableSeasons.length > 1) {
    if (calendarSeason && availableSeasons.includes(calendarSeason)) {
      dominantSeason = calendarSeason;
    } else {
      dominantSeason = winterCount >= summerCount ? 'Winter' : 'Summer';
    }
  }

  const categories = [...catCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k]) => k);

  const allSizes = [...sizeCounts.keys()].sort((a, b) => sizeSortRank(a) - sizeSortRank(b));

  const topSizes = [...sizeCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k]) => k);

  const topColors = [...colorCounts.entries()]
    .filter(([k]) => k.length <= 18 && !/\b(pack|off|%|bundle)\b|\(/i.test(k))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([k]) => k);

  const brandsOrTitleTokens = [...titleTokenCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([k]) => k);

  const materialsOrSpecs = [...specCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([k]) => k);

  return {
    categories,
    availableSeasons,
    dominantSeason,
    topSizes,
    allSizes,
    topColors,
    brandsOrTitleTokens,
    materialsOrSpecs,
    outOfStockTitles,
    minPrice: Number.isFinite(minPrice) ? minPrice : 0,
    maxPrice,
    saleCount,
    activeProductCount,
  };
}

export async function getStoreCatalogProfile(): Promise<StoreCatalogProfile> {
  const now = Date.now();
  if (_profileMemCache && _profileMemCache.expiresAt > now) {
    return _profileMemCache.profile;
  }
  const profile = await fetchStoreCatalogProfileRaw();
  if (profile.activeProductCount > 0) {
    _profileMemCache = { profile, expiresAt: now + 300_000 };
  }
  return profile;
}

export async function getActiveOptionsForFilter(params: {
  audience?: string;
  size?: string;
}): Promise<{ sizes: string[]; categories: string[]; colors: string[] }> {
  const rows = await getCachedCatalogSnapshot();
  const aud = (params.audience || '').toLowerCase();
  const { age, monthsRange, sizeTokens } = params.size
    ? extractAgeOrSizeTokens(params.size)
    : { age: null, monthsRange: null, sizeTokens: [] as string[] };

  const sizeCounts = new Map<string, number>();
  const catCounts = new Map<string, number>();
  const colorCounts = new Map<string, number>();

  for (const row of rows) {
    const dto = mapProductRow(row);
    if (!dto.is_preorder && dto.stock <= 0) continue;

    const hay = `${dto.name} ${dto.category_name || ''} ${String(row.tags || '')}`.toLowerCase();
    if (aud === 'boys' && /\b(girl|girls|frock)\b/.test(hay) && !/\b(boy|boys|unisex)\b/.test(hay)) continue;
    if (aud === 'girls' && /\b(boy|boys)\b/.test(hay) && !/\b(girl|girls|unisex)\b/.test(hay)) continue;
    if (aud === 'men' && /\b(women|ladies|girl|girls)\b/.test(hay) && !/\b(men|unisex)\b/.test(hay)) continue;
    if (aud === 'women' && /\b(men|gents|boy|boys)\b/.test(hay) && !/\b(women|unisex)\b/.test(hay)) continue;

    const inStockVars = dto.variants.filter((v) => v.stock > 0);
    const matchingVariants =
      age !== null || monthsRange !== null || sizeTokens.length > 0
        ? inStockVars.filter((v) => variantMatchesSizeOrAge(v.size, age, sizeTokens, monthsRange))
        : inStockVars;

    if ((age !== null || monthsRange !== null || sizeTokens.length > 0) && matchingVariants.length === 0) continue;

    for (const v of inStockVars) {
      if (v.size) sizeCounts.set(v.size, (sizeCounts.get(v.size) || 0) + 1);
    }

    if (dto.category_name) {
      const cn = dto.category_name.trim();
      const cnLower = cn.toLowerCase();
      const isOppositeCat =
        (aud === 'girls' && /\bboy/i.test(cnLower)) ||
        (aud === 'boys' && /\bgirl|frock/i.test(cnLower)) ||
        (aud === 'men' && /\bwomen|ladies|girl/i.test(cnLower)) ||
        (aud === 'women' && /\bmen|gents|boy/i.test(cnLower));
      // Skip bare gender-only category names (e.g. "Girls", "Boys") and opposite-gender categories
      if (!isOppositeCat && !(aud && cnLower === aud) && cnLower !== 'shop') {
        catCounts.set(cn, (catCounts.get(cn) || 0) + 1);
      }
    }

    for (const v of matchingVariants) {
      if (
        v.color &&
        v.color.length <= 18 &&
        !/\b(pack|bundle|off|%|set of|combo|trouser|pant|shirt|hoodie|jacket|frock|set)\b/i.test(v.color) &&
        !/[().]/.test(v.color)
      ) {
        colorCounts.set(v.color, (colorCounts.get(v.color) || 0) + 1);
      }
    }
  }

  // Deduplicate equivalent size labels (e.g. "3-4" and "3-4y" -> keep canonical "3-4y")
  const canonicalSizes = new Map<string, string>();
  for (const rawSz of sizeCounts.keys()) {
    const trimmed = rawSz.trim();
    const normKey = trimmed.toLowerCase().replace(/\s+/g, '').replace(/(\d+-\d+)$/, '$1y');
    const existing = canonicalSizes.get(normKey);
    if (!existing || trimmed.length > existing.length) {
      canonicalSizes.set(normKey, trimmed);
    }
  }
  const sizes = Array.from(canonicalSizes.values()).sort(
    (a, b) => sizeSortRank(a) - sizeSortRank(b) || a.localeCompare(b, undefined, { numeric: true })
  );
  const categories = Array.from(catCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([k]) => k);
  const colors = Array.from(colorCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k]) => k);

  return { sizes, categories, colors };
}

export async function getProductBySlugForAssistant(slug: string): Promise<AssistantProductDTO | null> {
  if (!slug) return null;
  const { data, error } = await supabaseAdmin
    .from('products')
    .select('*, product_images(*), product_variants(*), categories!category_id(name, slug)')
    .eq('slug', slug)
    .eq('is_active', true)
    .is('deleted_at', null)
    .maybeSingle();

  if (error || !data) return null;
  return mapProductRow(data as unknown as Record<string, unknown>);
}

export function parsePriceBudget(text: string): {
  minBudget: number | null;
  maxBudget: number | null;
  budgetMode: 'under' | 'range' | 'around' | null;
} {
  // 1. Explicit range: "500 se 1500", "500 se leke 1500", "between 500 and 1500", "500-1500"
  const rangeMatch =
    text.match(/\b(?:between\s*)?(?:rs\.?\s*)?(\d{3,5})\s*(?:se\s*(?:leke|le\s*kar)?|to|and|-|–)\s*(?:rs\.?\s*)?(\d{3,5})\b/i);
  if (rangeMatch) {
    const a = parseInt(rangeMatch[1], 10);
    const b = parseInt(rangeMatch[2], 10);
    if (a >= 100 && b >= 100) {
      return { minBudget: Math.min(a, b), maxBudget: Math.max(a, b), budgetMode: 'range' };
    }
  }

  // 2. Around / Round-about (±20% band): "2000 ke round about", "around 2000", "approx 2000", "qarib 2000", "~2000"
  const aroundMatch =
    text.match(/\b(?:around|approx(?:imately)?|about|nearly|qarib|qareeb|roughly|~)\s*(?:rs\.?\s*)?(\d{3,5})\b/i) ||
    text.match(/\b(?:rs\.?\s*)?(\d{3,5})\s*(?:ke\s*)?(?:round\s*about|around|qarib|qareeb|aas\s*paas|as\s*pas)\b/i);
  if (aroundMatch) {
    const target = parseInt(aroundMatch[1], 10);
    if (target >= 100) {
      return {
        minBudget: Math.round(target * 0.8),
        maxBudget: Math.round(target * 1.2),
        budgetMode: 'around',
      };
    }
  }

  // 3. Upper cap: "under 2000", "2000 ke under", "2000 se kam", "2000 tak", "below 1500"
  const maxMatch =
    text.match(/\b(?:under|below|max|upto|up\s*to|less\s*than|budget)\s*(?:rs\.?\s*)?(\d{3,5})\b/i) ||
    text.match(/\b(?:rs\.?\s*)?(\d{3,5})\s*(?:ke\s*under|ke\s*andar|se\s*kam|tak|range|budget)\b/i);
  if (maxMatch) {
    const cap = parseInt(maxMatch[1], 10);
    if (cap >= 100) {
      return { minBudget: null, maxBudget: cap, budgetMode: 'under' };
    }
  }

  return { minBudget: null, maxBudget: null, budgetMode: null };
}

export function parseCustomerQuery(
  rawQuery: string,
  profile: StoreCatalogProfile,
  customSynonyms: Array<{ input_text: string; output_text: string }> = []
): ParsedCustomerQuery {
  const normalized = applySynonyms(rawQuery, customSynonyms);
  const { age, sizeTokens } = extractAgeOrSizeTokens(normalized);
  const { minBudget, maxBudget, budgetMode } = parsePriceBudget(normalized);

  const matchedCategory =
    profile.categories.find((c) => normalized.includes(c.toLowerCase())) || null;
  const matchedColor =
    profile.topColors.find((c) => new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(normalized)) ||
    null;
  const matchedSpecOrMaterial =
    profile.materialsOrSpecs.find((s) => new RegExp(`\\b${s}\\b`, 'i').test(normalized)) || null;

  const requestedSeason = /\bsummer\b/i.test(normalized)
    ? 'Summer'
    : /\bwinter\b/i.test(normalized)
    ? 'Winter'
    : null;

  const saleOnly = /\b(sale|discount|discounts|offer|offers|off|sasta|deal|deals)\b/i.test(normalized);
  const wantsRestockInfo = /\b(restock|kab\s*a[ae]y?e?ga|kab\s*a[ae]y?e?gi|kab\s*mil|dobara\s*a|back\s*in\s*stock|out\s*of\s*stock)\b/i.test(
    rawQuery
  );

  const keywords = normalized
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(
      (t) =>
        t.length >= 2 &&
        !STOP_WORDS.has(t) &&
        !/^\d+$/.test(t) &&
        !/^\d{1,2}(?:-\d{1,2})?[ym]$/.test(t) &&
        !sizeTokens.includes(t) &&
        t !== 'y'
    );

  return {
    normalized,
    keywords: Array.from(new Set(keywords)),
    matchedCategory,
    matchedColor,
    matchedSpecOrMaterial,
    age,
    sizeTokens,
    minBudget,
    maxBudget,
    budgetMode,
    saleOnly,
    requestedSeason,
    wantsRestockInfo,
  };
}

export async function searchAssistantProducts(params: {
  rawQuery: string;
  customSynonyms?: Array<{ input_text: string; output_text: string }>;
  limit?: number;
  excludeProductIds?: string[];
  saleOnly?: boolean;
  minBudget?: number | null;
  maxBudget?: number | null;
  spotlightProductIds?: string[];
  spotlightCategoryIds?: string[];
}): Promise<{ products: AssistantProductDTO[]; totalMatched: number }> {
  const normalized = applySynonyms(params.rawQuery, params.customSynonyms);
  const { age, ages, monthsRange, sizeTokens } = extractAgeOrSizeTokens(normalized);
  const strictOnlyMode = /\b(only|sirf)\b/i.test(params.rawQuery);

  const gender: 'boys' | 'girls' | 'men' | 'women' | null = /\bboys\b/.test(normalized)
    ? 'boys'
    : /\bgirls\b/.test(normalized)
    ? 'girls'
    : /\bmen\b/.test(normalized)
    ? 'men'
    : /\bwomen\b/.test(normalized)
    ? 'women'
    : null;

  const tokens = normalized
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(
      (t) =>
        t.length >= 2 &&
        !STOP_WORDS.has(t) &&
        !/^\d+$/.test(t) &&
        t !== 'y' &&
        !/^(round|about|around|approx|approximately|between|darmiyan|darmyan|leke|kar|qarib|qareeb|aas|paas|material|fabric)$/i.test(t)
    );

  // Universal budget parsing: under X, X se Y, around X (±20%)
  const parsedBudget = parsePriceBudget(normalized);
  const minBudget = params.minBudget ?? parsedBudget.minBudget;
  const maxBudget = params.maxBudget ?? parsedBudget.maxBudget;

  // Strict seasonal guard: never show Winter/Fleece when customer asks for Summer (and vice versa)
  const wantsSummer = /\bsummer\b/i.test(normalized);
  const wantsWinter = /\bwinter\b/i.test(normalized);

  const rows = await getCachedCatalogSnapshot();

  const excludeSet = new Set(params.excludeProductIds || []);
  const spotlightProdSet = new Set(params.spotlightProductIds || []);
  const spotlightCatSet = new Set(params.spotlightCategoryIds || []);

  const scored = rows
    .map((row) => {
      const dto = mapProductRow(row);
      if (excludeSet.has(dto.id)) return null;
      if (!dto.is_preorder && dto.stock <= 0) return null;
      if (params.saleOnly && !(dto.compare_at_price && dto.compare_at_price > dto.price)) {
        return null;
      }
      if (maxBudget !== null && dto.price > maxBudget) return null;
      if (minBudget !== null && dto.price < minBudget) return null;

      const nameLower = dto.name.toLowerCase();
      const catLower = (dto.category_name || '').toLowerCase();
      if (wantsSummer && (/\b(winter|fleece|sweater|hoodie|jacket)\b/i.test(nameLower) || /\bwinter\b/i.test(catLower))) {
        return null;
      }
      if (wantsWinter && /\bsummer\b/i.test(nameLower)) {
        return null;
      }
      const colorText = dto.colors.join(' ').toLowerCase();
      const haystack = [
        dto.name,
        dto.category_name || '',
        typeof row.description === 'string' ? row.description : '',
        Array.isArray(row.tags) ? row.tags.join(' ') : '',
        colorText,
        dto.sizes.join(' '),
      ]
        .join(' ')
        .toLowerCase();

      let score = 0;

      // Exact phrase match bonus (e.g. "pack of 3", "cargo pants", "spider web", "minnie mouse")
      const cleanRawPhrase = params.rawQuery
        .toLowerCase()
        .replace(/\bcolor\b/g, '')
        .replace(/[^a-z0-9\s-]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (cleanRawPhrase.length >= 4 && (nameLower.includes(cleanRawPhrase) || colorText.includes(cleanRawPhrase))) {
        score += 45;
      }

      // Pack / Bundle intent strictness: if customer specifically asks for a pack/bundle, boost packs & skip non-packs
      if (/\b(pack|bundle|combo)\b/i.test(cleanRawPhrase)) {
        if (/\b(pack|bundle|combo)\b/i.test(nameLower) || /\b(pack|bundle|combo)\b/i.test(colorText)) {
          score += 30;
        } else {
          return null;
        }
      }

      // Gender filter/boost (works for kids stores AND adult stores)
      if (gender === 'boys') {
        if (/\bgirl(s)?\b/.test(nameLower) && !/\bunisex\b/.test(haystack)) return null;
        if (/\bboy(s)?\b/.test(haystack) || /\bunisex\b/.test(haystack)) score += 14;
      } else if (gender === 'girls') {
        if (/\bboy(s)?\b/.test(nameLower) && !/\bunisex\b/.test(haystack)) return null;
        if (/\bgirl(s)?\b/.test(haystack) || /\bunisex\b/.test(haystack)) score += 14;
      } else if (gender === 'men') {
        if (/\bwomen|ladies\b/.test(nameLower) && !/\bunisex\b/.test(haystack)) return null;
        if (/\bmen|gents|unisex\b/.test(haystack)) score += 14;
      } else if (gender === 'women') {
        if (/\bmen|gents\b/.test(nameLower) && !/\bwomen|unisex\b/.test(haystack)) return null;
        if (/\bwomen|ladies|unisex\b/.test(haystack)) score += 14;
      }

      // Size / age match against real IN-STOCK variants (supports single AND multi-age like "9 aur 10 saal"!)
      const inStockVariants = dto.variants.filter((v) => v.stock > 0);
      const wantsPack = /\b(pack|bundle|combo)\b/i.test(cleanRawPhrase);
      const agesToCheck = ages.length > 0 ? ages : age !== null ? [age] : [];
      const bestMultiSizeScore = (sizeLabel?: string | null) => {
        if (agesToCheck.length > 0) {
          return agesToCheck.reduce(
            (best, a) => Math.max(best, variantSizeMatchScore(sizeLabel, a, sizeTokens, monthsRange)),
            0
          );
        }
        return variantSizeMatchScore(sizeLabel, null, sizeTokens, monthsRange);
      };

      if (agesToCheck.length > 0 || monthsRange !== null || sizeTokens.length > 0) {
        const bestSizeScore = inStockVariants.reduce(
          (best, v) => Math.max(best, bestMultiSizeScore(v.size)),
          0
        );
        const titleScore = bestMultiSizeScore(dto.name);
        if (bestSizeScore > 0) {
          score += bestSizeScore === 2 ? 26 : 18;
        } else if (titleScore > 0 && dto.variants.length === 0) {
          score += 14;
        } else if (dto.variants.length > 0) {
          return null;
        }
      }

      // Keyword token matching (color, product type, category, title) — exclude gender AND age/size tokens (e.g. 5y, 8y)
      const nonGenderTokens = Array.from(
        new Set(
          tokens.filter(
            (t) =>
              t !== 'boys' &&
              t !== 'girls' &&
              t !== 'men' &&
              t !== 'women' &&
              !sizeTokens.includes(t) &&
              !/^\d{1,2}(?:-\d{1,2})?[ym]$/.test(t)
          )
        )
      );

      const PRODUCT_TYPE_WORDS = new Set([
        'jeans', 'denim', 'trouser', 'hoodie', 'sweatshirt', 'frock', 'jacket',
        'tracksuit', 'shorts', 'shoes', 'shirt', 'tshirt', 'sweater', 'kurta', 'dress', 'coord',
      ]);
      const tagsText = Array.isArray(row.tags) ? row.tags.join(' ').toLowerCase() : '';
      const titleWords = nameLower
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3);

      const KNOWN_COLORS = new Set([
        'black', 'white', 'red', 'blue', 'navy', 'pink', 'green', 'olive', 'yellow',
        'brown', 'grey', 'gray', 'maroon', 'purple', 'orange', 'beige', 'cream', 'peach', 'sky', 'mustard', 'teal',
      ]);
      const queryColorTokens = nonGenderTokens.filter((t) => KNOWN_COLORS.has(t));
      const queryOtherTokens = nonGenderTokens.filter((t) => !KNOWN_COLORS.has(t));

      let colorHitCount = 0;
      let otherHitCount = 0;
      for (const tok of nonGenderTokens) {
        // Expand "trouser"/"bottoms" to match Category (Bottoms/Trousers/Jeans/Shorts), Tags & Titles (never Denim Jackets!)
        const matchTokens =
          tok === 'trouser' || tok === 'bottoms' || tok === 'bottom'
            ? ['bottom', 'trouser', 'sweatpant', 'pant', 'jogger', 'cargo', 'jeans', 'short', 'legging']
            : [tok];

        const isColorTok = KNOWN_COLORS.has(tok);
        const colorWordRx = isColorTok ? new RegExp(`\\b${tok}\\b`, 'i') : null;

        const hitNameExact = isColorTok
          ? Boolean(colorWordRx?.test(nameLower))
          : matchTokens.some((mt) => nameLower.includes(mt));
        // Universal root/prefix & typo match against live DB title words (e.g. "spidermn"/"spiderman" -> "spider", "tracksuis" -> "tracksuit")
        const hitNameFuzzy =
          !isColorTok &&
          !hitNameExact &&
          tok.length >= 4 &&
          titleWords.some(
            (tw) =>
              (tw.length >= 4 && (tok.startsWith(tw) || tw.startsWith(tok))) ||
              (tw.length >= 5 && editDistance(tok, tw) <= (tok.length >= 7 ? 2 : 1))
          );
        const hitName = hitNameExact || hitNameFuzzy;
        const hitCat = isColorTok
          ? Boolean(colorWordRx?.test(dto.category_name || ''))
          : matchTokens.some((mt) => (dto.category_name || '').toLowerCase().includes(mt));
        const hitTags = isColorTok
          ? Boolean(colorWordRx?.test(tagsText))
          : matchTokens.some((mt) => tagsText.includes(mt));
        const hitColor = isColorTok
          ? dto.colors.some((c) => Boolean(colorWordRx?.test(c)))
          : dto.colors.some((c) => c.toLowerCase().includes(tok));
        // Product-type words AND color words must NEVER falsely match marketing copy in description
        // (e.g. "red" must NEVER match "layered"/"textured"/"paired" in a Blue/Black jacket's description!)
        const hitHay =
          isColorTok || PRODUCT_TYPE_WORDS.has(tok)
            ? hitTags
            : matchTokens.some((mt) => haystack.includes(mt));

        // Strict "only pants" / "only shirts" isolation: exclude full sets/tracksuits when user explicitly says "only"!
        if (
          strictOnlyMode &&
          /^(trouser|trousers|pant|pants|jeans|denim|jogger|joggers|sweatpant|sweatpants|cargo|bottoms)$/.test(tok) &&
          /\b(tracksuit|hoodie|sweatshirt|co-?ord|set)\b/.test(nameLower)
        ) {
          return null;
        }
        if (
          strictOnlyMode &&
          /^(shirt|shirts|tshirt|t-shirt|sweatshirt|hoodie|top|tops)$/.test(tok) &&
          /\b(tracksuit|co-?ord|set|trouser|pant|jogger)\b/.test(nameLower)
        ) {
          return null;
        }

        const matched = hitName || hitColor || hitCat || hitHay;
        if (matched) {
          if (KNOWN_COLORS.has(tok)) colorHitCount++;
          else otherHitCount++;
        }

        if (hitName) {
          score += hitNameExact ? 14 : 11;
          // Strictly separate single bottoms (joggers/sweatpants/trousers/jeans/shorts) from full tracksuit sets!
          if (tok === 'trouser' || tok === 'bottoms' || tok === 'bottom') {
            if (!/\b(tracksuit|hoodie|sweatshirt|co-?ord|set)\b/.test(nameLower)) {
              score += 28;
            } else {
              score -= 10;
            }
          }
        } else if (hitColor) {
          score += 11;
        } else if (hitCat) {
          score += 14;
          if (tok === 'trouser' || tok === 'bottoms' || tok === 'bottom') {
            if (/bottom|trouser|jean|pant|short/i.test(dto.category_name || '')) score += 26;
          }
        } else if (hitHay) {
          score += 5;
        }
      }

      // Multi-color OR-matching: "red and black" requires AT LEAST ONE color match (not both on same item!),
      // while non-color tokens (e.g. "pants", "hoodie") still enforce majority match!
      if (queryColorTokens.length > 0 && colorHitCount === 0) {
        return null;
      }
      if (queryOtherTokens.length > 0 && otherHitCount === 0) {
        return null;
      }
      if (queryOtherTokens.length >= 3 && otherHitCount < Math.ceil(queryOtherTokens.length * 0.5)) {
        return null;
      }

      // Pick the exact matching IN-STOCK variant (preferring single non-pack colors & lower-bound age like 4y -> 4-5y!)
      const hasSizeReq = agesToCheck.length > 0 || monthsRange !== null || sizeTokens.length > 0;
      const isPackColor = (c?: string | null) => Boolean(c && /\b(pack|bundle|combo|off|%)\b/i.test(c));
      const colorTokens = nonGenderTokens.filter((t) =>
        dto.variants.some((v) => v.color && v.color.toLowerCase().includes(t))
      );

      let bestVariant: AssistantVariantDTO | null = null;
      let bestVarScore = -1;
      for (const v of inStockVariants) {
        let vs = 0;
        if (!wantsPack && isPackColor(v.color)) vs -= 20; // NEVER auto-select Pack of 3 unless requested!
        const szScore = hasSizeReq ? bestMultiSizeScore(v.size) : 0;
        if (szScore === 2) vs += 30;
        else if (szScore === 1) vs += 16;
        if (colorTokens.length > 0 && v.color) {
          const cLower = v.color.toLowerCase();
          if (colorTokens.some((ct) => cLower === ct || cLower.startsWith(ct))) vs += 26;
          else if (colorTokens.some((ct) => cLower.includes(ct))) vs += 18;
        }
        if (vs > bestVarScore) {
          bestVarScore = vs;
          bestVariant = v;
        }
      }
      if (bestVariant) {
        dto.recommended_variant_id = bestVariant.id;
      }

      // Smart Recommendation Boost: favor well-stocked inventory, available variations, featured picks, and gentle Admin Spotlight tie-breaker
      if (Boolean(row.is_featured)) score += 5;
      if (spotlightProdSet.has(dto.id)) score += 4;
      if (row.category_id && spotlightCatSet.has(String(row.category_id))) score += 2;
      if (dto.stock > 0) {
        score += Math.min(6, Math.floor(dto.stock / 5));
      }
      if (inStockVariants.length > 1) {
        score += Math.min(4, Math.floor(inStockVariants.length / 2));
      }
      if (typeof row.created_at === 'string') {
        const ageDays = (Date.now() - new Date(row.created_at).getTime()) / 86_400_000;
        if (ageDays >= 0 && ageDays <= 30) score += 4;
        else if (ageDays > 30 && ageDays <= 90) score += 2;
      }
      return { dto, score };
    })
    .filter((x): x is { dto: AssistantProductDTO; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);

  const limit = Math.min(params.limit ?? 12, 24);
  return {
    products: scored.slice(0, limit).map((s) => s.dto),
    totalMatched: scored.length,
  };
}

export async function getFeaturedOrBestSellerProducts(params?: {
  mode?: 'best_sellers' | 'new_arrivals' | 'sale';
  limit?: number;
  excludeProductIds?: string[];
  spotlightProductIds?: string[];
  spotlightCategoryIds?: string[];
  preferredAudience?: string | null;
  preferredSize?: string | null;
  preferredColor?: string | null;
}): Promise<AssistantProductDTO[]> {
  const rows = await getCachedCatalogSnapshot();
  const excludeSet = new Set(params?.excludeProductIds || []);
  const spotlightProdSet = new Set(params?.spotlightProductIds || []);
  const spotlightCatSet = new Set(params?.spotlightCategoryIds || []);
  const mode = params?.mode || 'best_sellers';
  const aud = (params?.preferredAudience || '').toLowerCase();
  const prefColor = (params?.preferredColor || '').toLowerCase();
  const { age, ages, monthsRange, sizeTokens } = params?.preferredSize
    ? extractAgeOrSizeTokens(params.preferredSize)
    : { age: null, ages: [] as number[], monthsRange: null, sizeTokens: [] as string[] };
  const hasSizePref = age !== null || ages.length > 0 || monthsRange !== null || sizeTokens.length > 0;

  const active = rows
    .map((row) => {
      const dto = mapProductRow(row);
      const inStockVars = dto.variants.filter((v) => v.stock > 0);
      const inStockVarCount = inStockVars.length;
      const isSpotProd = spotlightProdSet.has(dto.id);
      const isSpotCat = Boolean(row.category_id && spotlightCatSet.has(String(row.category_id)));
      const featured = Boolean(row.is_featured);
      const soldCount = Number(row.sold_count ?? 0);
      const createdAt = String(row.created_at || '');
      const ageDays = createdAt
        ? Math.max(0, (Date.now() - new Date(createdAt).getTime()) / 86_400_000)
        : 365;

      // Smart Spotlight + Session Memory + High-Stock + Rich-Variation composite score
      let priorityScore = 0;
      if (isSpotProd) priorityScore += 45;
      if (isSpotCat) priorityScore += 25;
      if (featured) priorityScore += 10;
      priorityScore += Math.min(18, Math.floor(dto.stock / 3));
      priorityScore += Math.min(16, inStockVarCount * 2);
      priorityScore += Math.min(15, soldCount);
      if (mode === 'new_arrivals') {
        priorityScore += ageDays <= 14 ? 40 : ageDays <= 45 ? 24 : ageDays <= 90 ? 10 : 0;
      }

      // Session memory awareness: boost matching gender/size/color and pre-select the remembered size!
      const nLower = dto.name.toLowerCase();
      if (aud === 'boys' && (/\bboy(s)?\b/.test(nLower) || /\bunisex\b/.test(nLower))) priorityScore += 14;
      if (aud === 'girls' && (/\bgirl(s)?|frock\b/.test(nLower) || /\bunisex\b/.test(nLower))) priorityScore += 14;
      if (prefColor && (new RegExp(`\\b${prefColor}\\b`, 'i').test(nLower) || dto.colors.some((c) => new RegExp(`\\b${prefColor}\\b`, 'i').test(c)))) {
        priorityScore += 10;
      }
      if (hasSizePref && inStockVars.length > 0) {
        const matchedVar = inStockVars.find(
          (v) => variantSizeMatchScore(v.size, age, sizeTokens, monthsRange) > 0
        );
        if (matchedVar) {
          dto.recommended_variant_id = matchedVar.id;
          priorityScore += 16;
        }
      }

      return { dto, priorityScore, createdAt };
    })
    .filter((x) => !excludeSet.has(x.dto.id) && (x.dto.is_preorder || x.dto.stock > 0))
    .filter((x) => (mode === 'sale' ? Boolean(x.dto.compare_at_price && x.dto.compare_at_price > x.dto.price) : true));

  active.sort((a, b) => b.priorityScore - a.priorityScore || b.createdAt.localeCompare(a.createdAt));

  return active.slice(0, params?.limit ?? 3).map((x) => x.dto);
}

export async function searchSameCategoryRecommendation(params: {
  productId: string;
  preferredSize?: string | null;
  excludeProductIds?: string[];
  preferredAudience?: string | null;
}): Promise<AssistantProductDTO | null> {
  const { data: source } = await supabaseAdmin
    .from('products')
    .select('id, category_id, name')
    .eq('id', params.productId)
    .maybeSingle();

  if (!source?.category_id) return null;

  const srcName = String(source.name || '').toLowerCase();
  const srcGender: 'boys' | 'girls' | 'men' | 'women' | null =
    /\bboy(s)?\b/.test(srcName)
      ? 'boys'
      : /\bgirl(s)?|frock\b/.test(srcName)
      ? 'girls'
      : /\bmen|gents\b/.test(srcName)
      ? 'men'
      : /\bwomen|ladies\b/.test(srcName)
      ? 'women'
      : (params.preferredAudience as 'boys' | 'girls' | 'men' | 'women' | null) || null;

  const excludeSet = new Set([source.id, ...(params.excludeProductIds || [])]);

  const { data: siblings } = await supabaseAdmin
    .from('products')
    .select('*, product_images(*), product_variants(*), categories!category_id(name, slug)')
    .eq('category_id', source.category_id)
    .eq('is_active', true)
    .is('deleted_at', null)
    .neq('id', source.id)
    .order('is_featured', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(30);

  const candidates = ((siblings || []) as unknown as Array<Record<string, unknown>>)
    .map(mapProductRow)
    .filter((p) => {
      if (excludeSet.has(p.id)) return false;
      if (!p.is_preorder && p.stock <= 0) return false;
      const n = p.name.toLowerCase();
      // Strict gender match: NEVER recommend Girls for a Boys item or Boys for a Girls item!
      if (srcGender === 'boys' && /\bgirl(s)?|frock\b/.test(n) && !/\bunisex\b/.test(n)) return false;
      if (srcGender === 'girls' && /\bboy(s)?\b/.test(n) && !/\bunisex\b/.test(n)) return false;
      if (srcGender === 'men' && /\bwomen|ladies|girl(s)?\b/.test(n) && !/\bunisex\b/.test(n)) return false;
      if (srcGender === 'women' && /\bmen|gents|boy(s)?\b/.test(n) && !/\bunisex\b/.test(n)) return false;
      return true;
    });

  if (candidates.length === 0) return null;

  if (params.preferredSize) {
    const szLower = params.preferredSize.toLowerCase().trim();
    const sameSizeMatch = candidates.find((p) =>
      p.variants.some((v) => v.stock > 0 && v.size && v.size.toLowerCase().trim() === szLower)
    );
    if (sameSizeMatch) {
      const matchedVar = sameSizeMatch.variants.find(
        (v) => v.stock > 0 && v.size && v.size.toLowerCase().trim() === szLower
      );
      if (matchedVar) sameSizeMatch.recommended_variant_id = matchedVar.id;
      return sameSizeMatch;
    }
  }

  return candidates[0];
}

let _sizeGuideNamesCache: { names: string[]; expiresAt: number } | null = null;

export async function listAssistantSizeGuideNames(): Promise<string[]> {
  const now = Date.now();
  if (_sizeGuideNamesCache && _sizeGuideNamesCache.expiresAt > now) {
    return _sizeGuideNamesCache.names;
  }
  const guides = await getSizeGuides();
  const names = (guides || []).map((g) => g.name).filter(Boolean);
  _sizeGuideNamesCache = { names, expiresAt: now + 300_000 };
  return names;
}

type RawSizeGuideRow = {
  name?: string;
  unit?: string;
  image_url?: string;
  chart_data?: { rows?: Array<Record<string, string>>; unit?: string } | Array<Record<string, string>>;
};

function mapSizeGuideRow(sg: RawSizeGuideRow, fallbackName?: string): AssistantSizeChartDTO {
  const rawChart = sg.chart_data;
  const rows = Array.isArray(rawChart)
    ? rawChart
    : rawChart && typeof rawChart === 'object' && Array.isArray(rawChart.rows)
    ? rawChart.rows
    : [];
  const unit = sg.unit || (!Array.isArray(rawChart) && rawChart?.unit) || 'INCHES';
  return {
    name: sg.name || fallbackName || 'Size Guide',
    unit: String(unit).toUpperCase(),
    rows,
    image_url: sg.image_url || undefined,
  };
}

export async function fetchSizeChartForProduct(productId: string): Promise<AssistantSizeChartDTO | null> {
  if (!productId) return null;

  // Priority 1: Product's OWN directly linked size_guide_id
  const { data: prod } = await supabaseAdmin
    .from('products')
    .select('name, category_id, size_guide_id, size_guides(*)')
    .eq('id', productId)
    .maybeSingle();

  const directSg = (prod as unknown as {
    name?: string;
    category_id?: string | null;
    size_guides?: RawSizeGuideRow | null;
  } | null)?.size_guides;

  if (directSg) {
    return mapSizeGuideRow(directSg, `${prod?.name || 'Product'} Size Guide`);
  }

  // Priority 2: Sibling active product in the EXACT SAME category that has a linked size_guide_id
  const catId = (prod as unknown as { category_id?: string | null } | null)?.category_id;
  if (catId) {
    const { data: sibling } = await supabaseAdmin
      .from('products')
      .select('size_guides(*)')
      .eq('category_id', catId)
      .eq('is_active', true)
      .is('deleted_at', null)
      .not('size_guide_id', 'is', null)
      .limit(1)
      .maybeSingle();

    const siblingSg = (sibling as unknown as { size_guides?: RawSizeGuideRow | null } | null)?.size_guides;
    if (siblingSg) {
      return mapSizeGuideRow(siblingSg);
    }
  }

  return null;
}

export async function fetchAssistantSizeChart(query?: string): Promise<AssistantSizeChartDTO | null> {
  const guides = await getSizeGuides();
  if (!guides || guides.length === 0) return null;
  const q = (query || '').toLowerCase().trim();
  if (!q) return null;

  // Exclude generic words so a specific product/category NEVER falsely matches an unrelated guide via "kids"/"winter"/"set"
  const genericWords = new Set([
    'size', 'chart', 'guide', 'kids', 'boys', 'girls', 'men', 'women', 'unisex',
    'winter', 'summer', 'fleece', 'cotton', 'for', 'the', 'and', 'with', 'set', 'premium', 'quality',
  ]);
  const tokens = q
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !genericWords.has(t));

  // Score by exact guide name match first, then specific category/item token overlap
  let bestGuide: (typeof guides)[number] | null = null;
  let bestScore = 0;
  for (const g of guides) {
    const nameL = g.name.toLowerCase();
    let score = 0;
    if (q.includes(nameL) || nameL.includes(q)) score += 20;
    for (const tok of tokens) {
      if (nameL.includes(tok)) score += 6;
    }
    if (score > bestScore) {
      bestScore = score;
      bestGuide = g;
    }
  }
  if (!bestGuide || bestScore === 0) return null;
  return {
    name: bestGuide.name,
    unit: bestGuide.unit || 'INCHES',
    rows: Array.isArray(bestGuide.chart_data) ? bestGuide.chart_data : [],
    image_url: bestGuide.image_url,
  };
}

function phoneLast10(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

function constantTimeHashEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export async function trackAssistantOrder(
  orderNumber: string,
  phone: string,
  signedAccessToken?: string | null
): Promise<AssistantOrderDTO | null> {
  const cleanToken = (signedAccessToken || '').trim();
  const cleanRaw = orderNumber.replace(/^#+/, '').replace(/[.,;:!?]+$/, '').trim().toUpperCase();
  const digitsOnly = cleanRaw.replace(/\D/g, '');
  const inputLast10 = phoneLast10(phone);
  const natPhone = normalizePkPhone(phone.trim());

  // Path A: Signed unguessable order access_token (e.g. from /order/<token> confirmation link)
  let matched: Record<string, unknown> | null = null;
  let verifiedBySignedToken = false;

  if (cleanToken.length >= 24 && /^[a-zA-Z0-9_-]{24,128}$/.test(cleanToken)) {
    const { data: tokenRow } = await supabaseAdmin
      .from('orders')
      .select(
        'id, order_number, status, fulfillment_status, payment_status, total, created_at, customer_phone, tracking_number, courier_name, tracking_url, access_token, items, order_items(name, variant_label, quantity)'
      )
      .eq('access_token', cleanToken)
      .is('deleted_at', null)
      .maybeSingle();
    if (tokenRow && constantTimeHashEqual(String(tokenRow.access_token || ''), cleanToken)) {
      matched = tokenRow as unknown as Record<string, unknown>;
      verifiedBySignedToken = true;
    }
  }

  // Path B: Exact order_number + constant-time phone verification (NEVER exposes access_token!)
  if (!matched) {
    if (!cleanRaw || (!inputLast10 && !natPhone)) {
      constantTimeHashEqual('dummy', 'mismatch');
      return null;
    }

    const orFilters = [`order_number.ilike.${cleanRaw}`];
    if (digitsOnly.length >= 3) {
      orFilters.push(`order_number.ilike.%-${digitsOnly}`);
      orFilters.push(`order_number.ilike.%${digitsOnly}`);
    }

    const { data: candidates, error } = await supabaseAdmin
      .from('orders')
      .select(
        'id, order_number, status, fulfillment_status, payment_status, total, created_at, customer_phone, tracking_number, courier_name, tracking_url, items, order_items(name, variant_label, quantity)'
      )
      .is('deleted_at', null)
      .or(orFilters.join(','))
      .order('created_at', { ascending: false })
      .limit(10);

    if (error || !candidates || candidates.length === 0) {
      constantTimeHashEqual('dummy', 'mismatch');
      return null;
    }

    for (const row of candidates) {
      const rawDb = String(row.customer_phone || '');
      const dbLast10 = phoneLast10(rawDb);
      const dbNorm = normalizePkPhone(rawDb);
      const matchLast10 = Boolean(inputLast10 && dbLast10 && constantTimeHashEqual(inputLast10, dbLast10));
      const matchNorm = Boolean(natPhone && dbNorm && constantTimeHashEqual(natPhone, dbNorm));
      if (matchLast10 || matchNorm) {
        matched = row as unknown as Record<string, unknown>;
        break;
      }
    }
  }

  if (!matched) return null;

  const rawItems =
    Array.isArray(matched.order_items) && matched.order_items.length > 0
      ? (matched.order_items as Array<{ name?: string; variant_label?: string | null; quantity?: number }>)
      : Array.isArray(matched.items)
      ? (matched.items as Array<{ name?: string; variant_label?: string | null; quantity?: number }>)
      : [];

  const itemsSummary = rawItems
    .slice(0, 4)
    .map((it) => `${it.name || 'Item'}${it.variant_label ? ` (${it.variant_label})` : ''} ×${it.quantity || 1}`);

  const ordNum = String(matched.order_number);
  const trackingNum = matched.tracking_number ? String(matched.tracking_number) : null;
  const courierName = matched.courier_name ? String(matched.courier_name) : null;

  // Live courier status lookup (PostEx) with 3.5s safe timeout
  let liveCourierStatus: string | null = null;
  let liveCourierCity: string | null = null;
  if (trackingNum && (!courierName || /postex/i.test(courierName))) {
    try {
      const client = new PostExClient();
      const postexRes = await Promise.race([
        client.trackSingleOrder(trackingNum),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 3500)),
      ]);
      if (postexRes && (postexRes.statusCode === 200 || postexRes.statusCode === '200') && postexRes.dist) {
        liveCourierStatus = getLatestPostExStatus(postexRes.dist) || null;
        liveCourierCity = postexRes.dist.cityName || null;
      }
    } catch {
      // Graceful fallback to DB status if courier API is temporarily slow
    }
  }

  const courierTrackingUrl =
    (matched.tracking_url ? String(matched.tracking_url) : null) ||
    (trackingNum && (!courierName || /postex/i.test(courierName))
      ? `https://postex.pk/tracking?cn=${encodeURIComponent(trackingNum)}`
      : null);

  // SECURITY: NEVER echo orders.access_token (or name/address/phone/email) in guest tracking responses or chat logs!
  const trackUrl = trackingNum
    ? `/track-order?cn=${encodeURIComponent(trackingNum)}`
    : `/track-order`;

  // Suppress unused variable lint while preserving verifiedBySignedToken audit clarity
  void verifiedBySignedToken;

  return {
    order_number: ordNum,
    status: String(matched.status || 'pending'),
    fulfillment_status: matched.fulfillment_status ? String(matched.fulfillment_status) : null,
    live_courier_status: liveCourierStatus,
    live_courier_city: liveCourierCity,
    payment_status: matched.payment_status ? String(matched.payment_status) : null,
    total_amount: Number(matched.total ?? 0),
    created_at: String(matched.created_at || ''),
    tracking_number: trackingNum,
    courier_name: courierName,
    courier_tracking_url: courierTrackingUrl,
    items_summary: itemsSummary,
    track_url: trackUrl,
  };
}
