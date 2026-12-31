import crypto from 'crypto';
import { scoreFuzzyProductMatch, normalizeRepeatedChars, extractSizeChartTopic } from '@/lib/ai/assistant-intent-guard';
import { supabaseAdmin } from '@/lib/supabase/admin';
import {
  normalizeUniversalText,
  parseMultiItemQueries,
  executeBatchedAssistantSearch,
  type BatchedSubQueryResult,
  type RpcSearchQueryPayload,
  type RpcSearchRow,
  type SearchRpcRunner,
} from './assistant-search-engine';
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
  category_id?: string | null;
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

// Universal linguistic-only helpers (zero store-specific garments/brands — store vocabulary lives in `assistant_training` DB!)
const STOP_WORDS = new Set([
  'mera', 'meri', 'mere', 'ka', 'ki', 'ke', 'ko', 'k', 'h', 'hai', 'hain', 'ho', 'he',
  'all', 'article', 'articles', 'dikao', 'dikhao', 'dikha', 'dikhaen', 'show', 'me',
  'kia', 'kya', 'avable', 'available', 'avl', 'please', 'pls', 'plz', 'ji', 'bhai',
  'for', 'chahye', 'chahiye', 'chaye', 'want', 'need', 'the', 'a', 'an', 'in', 'of',
  'with', 'and', 'or', 'color', 'colour', 'size', 'sizes', 'price', 'rate', 'kitne',
  'kitna', 'items', 'item', 'batao', 'bataen', 'mujhe',
  'aur', 'more', 'other', 'options', 'best', 'sellers', 'new', 'arrivals', 'sale',
  'under', 'below', 'max', 'upto', 'budget', 'tak', 'kam', 'range', 'rs', 'pkr', 'se', 'to', 'less', 'than',
  'mei', 'mein', 'mn', 'kro', 'karo', 'krdo', 'kardo', 'only', 'sirf', 'just', 'bhi', 'koii', 'koi', 'kuch', 'wala', 'wali', 'wale',
  'sal', 'saal', 'salk', 'saalk', 'salka', 'saalka',
  'is', 'are', 'am', 'was', 'were', 'be', 'been', 'do', 'does', 'did', 'have', 'has', 'had', 'can', 'could', 'will', 'would', 'you', 'your', 'we', 'our',
  'this', 'that', 'these', 'those', 'they', 'them', 'their', 'thes', 'tthes', 'thse', 'there', 'here', 'any', 'some', 'many', 'much',
  'avail', 'aval', 'availble', 'avaibble', 'avalable', 'avialable', 'avaiable', 'stock', 'instock',
  'ye', 'yeh', 'wo', 'woh', 'sab', 'sub', 'sary', 'saare', 'saaray', 'inmein', 'unmein', 'konsa', 'kaunsa', 'konse', 'kaunse', 'mil', 'milega', 'milenge',
]);

export function applySynonyms(
  rawQuery: string,
  customSynonyms: Array<{ input_text: string; output_text: string }> = []
): string {
  return normalizeUniversalText(rawQuery, customSynonyms);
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

const runAssistantSearchRpc: SearchRpcRunner = async (queries: RpcSearchQueryPayload[]) => {
  const { data, error } = await supabaseAdmin.rpc('search_products_for_assistant', {
    p_queries: queries,
  });
  return {
    data: (data as RpcSearchRow[] | null) ?? null,
    error: error ? { message: error.message, code: error.code } : null,
  };
};

/**
 * Lightweight paginated summary loader ONLY for the 5-min cached StoreCatalogProfile
 * (categories, sizes, colors, price range — never full descriptions/images, NEVER capped at 150!).
 */
async function fetchCatalogProfileSummaryRows(): Promise<Array<Record<string, unknown>>> {
  const allRows: Array<Record<string, unknown>> = [];
  const PAGE = 500;
  for (let page = 0; page < 10; page++) {
    const from = page * PAGE;
    const to = from + PAGE - 1;
    const { data, error } = await supabaseAdmin
      .from('products')
      .select(
        'id, name, slug, price, compare_price, stock, is_featured, is_preorder, category_id, tags, created_at, product_variants(id, size, custom_value, color, price, compare_price, stock, active), categories!category_id(name, slug)'
      )
      .eq('is_active', true)
      .is('deleted_at', null)
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      console.error('[Assistant Profile] DB summary error:', error);
      throw error;
    }
    const batch = (data || []) as unknown as Array<Record<string, unknown>>;
    allRows.push(...batch);
    if (batch.length < PAGE) break;
  }
  return allRows;
}

let _profileSummaryCache: { rows: Array<Record<string, unknown>>; expiresAt: number } | null = null;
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
  _profileSummaryCache = null;
  _profileMemCache = null;
  _opsMemCache = null;
}

async function getCachedProfileSummaryRows(): Promise<Array<Record<string, unknown>>> {
  const now = Date.now();
  if (_profileSummaryCache && _profileSummaryCache.expiresAt > now) {
    return _profileSummaryCache.rows;
  }
  const rows = await fetchCatalogProfileSummaryRows();
  if (rows.length > 0) {
    _profileSummaryCache = { rows, expiresAt: now + 300_000 };
  }
  return rows;
}

async function fetchStoreCatalogProfileRaw(): Promise<StoreCatalogProfile> {
  // Derive categories, sizes, colors, price range & sale count strictly from REAL active in-stock products!
  // Empty / out-of-season categories (e.g. Summer with 0 active items) will NEVER be suggested!
  const rows = await getCachedProfileSummaryRows();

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
  const rows = await getCachedProfileSummaryRows();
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

/**
 * Universal batched multi-item search backed by `public.search_products_for_assistant` RPC.
 * Executes all sub-items in a single Postgres round-trip with strict unit-safe size matching
 * and honest per-item stock status.
 */
export async function searchAssistantMultiItem(params: {
  rawMessage: string;
  customSynonyms?: Array<{ input_text: string; output_text: string }>;
  storeColors?: string[];
  perQueryLimit?: number;
  excludeProductIds?: string[];
  currencySymbol?: string;
  rpcRunner?: SearchRpcRunner;
}): Promise<{
  subResults: BatchedSubQueryResult[];
  products: AssistantProductDTO[];
  totalMatched: number;
}> {
  const subQueries = parseMultiItemQueries(params.rawMessage, {
    customSynonyms: params.customSynonyms,
    storeColors: params.storeColors,
  });

  const subResults = await executeBatchedAssistantSearch(
    subQueries,
    params.rpcRunner || runAssistantSearchRpc,
    {
      perQueryLimit: params.perQueryLimit ?? 6,
      excludeIds: params.excludeProductIds,
      currencySymbol: params.currencySymbol,
    }
  );

  const deduped = new Map<string, AssistantProductDTO>();
  for (const sr of subResults) {
    for (const p of sr.products) {
      if (!deduped.has(p.id)) deduped.set(p.id, p);
    }
  }

  // Unique count: never inflate totalMatched by summing overlapping sub-clauses!
  const uniqueMaxClause = subResults.reduce((mx, sr) => Math.max(mx, sr.totalMatched), 0);
  const uniqueTotal =
    subResults.length <= 1
      ? uniqueMaxClause
      : Math.max(deduped.size, uniqueMaxClause);

  return {
    subResults,
    products: Array.from(deduped.values()).slice(0, 18),
    totalMatched: uniqueTotal,
  };
}

/**
 * Indexed Postgres product search backed by `public.search_products_for_assistant` RPC.
 * ZERO `.limit(150)` / full-catalog JS scans! Works identically on 200 or 50,000+ products.
 */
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
  storeColors?: string[];
}): Promise<{ products: AssistantProductDTO[]; totalMatched: number }> {
  const limit = Math.min(params.limit ?? 12, 24);
  const parsedList = parseMultiItemQueries(params.rawQuery, {
    customSynonyms: params.customSynonyms,
    storeColors: params.storeColors,
  });

  // Merge budget & sale overrides from caller into the primary sub-query
  const baseSub = parsedList[0] || {
    key: 'q_0',
    label: params.rawQuery,
    rawClause: params.rawQuery,
    q: '',
    colors: [],
    sizeSpecs: [],
    minPrice: null,
    maxPrice: null,
    saleOnly: false,
    strictOnly: false,
    audience: null,
    isNamedItemQuery: false,
  };

  const singleQuery = {
    ...baseSub,
    minPrice: params.minBudget ?? baseSub.minPrice,
    maxPrice: params.maxBudget ?? baseSub.maxPrice,
    saleOnly: Boolean(params.saleOnly || baseSub.saleOnly),
  };

  try {
    const [result] = await executeBatchedAssistantSearch([singleQuery], runAssistantSearchRpc, {
      perQueryLimit: limit,
      excludeIds: params.excludeProductIds,
    });
    if (!result) return { products: [], totalMatched: 0 };

    // Apply gentle Admin Spotlight tie-breaker on the returned ranked slice (without hiding exact matches)
    const spotProds = new Set(params.spotlightProductIds || []);
    const spotCats = new Set(params.spotlightCategoryIds || []);
    const ranked =
      spotProds.size > 0 || spotCats.size > 0
        ? [...result.products].sort((a, b) => {
            const sa = (spotProds.has(a.id) ? 2 : 0) + (a.category_id && spotCats.has(a.category_id) ? 1 : 0);
            const sb = (spotProds.has(b.id) ? 2 : 0) + (b.category_id && spotCats.has(b.category_id) ? 1 : 0);
            return sb - sa;
          })
        : result.products;

    return {
      products: ranked.slice(0, limit),
      totalMatched: result.totalMatched,
    };
  } catch (err) {
    console.warn('[Assistant Search] search_products_for_assistant RPC unavailable (un-migrated DB?):', err);
    return { products: [], totalMatched: 0 };
  }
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
  const mode = params?.mode || 'best_sellers';
  const limit = Math.min(params?.limit ?? 3, 24);
  const queryParts = [params?.preferredAudience, params?.preferredColor, params?.preferredSize].filter(Boolean).join(' ');
  const parsed = parseMultiItemQueries(queryParts || 'featured')[0];

  try {
    const [res] = await executeBatchedAssistantSearch(
      [
        {
          ...parsed,
          q: params?.preferredAudience ? params.preferredAudience : '',
          colors: params?.preferredColor ? [params.preferredColor.toLowerCase()] : [],
          saleOnly: mode === 'sale',
          isNamedItemQuery: false,
        },
      ],
      runAssistantSearchRpc,
      {
        perQueryLimit: Math.max(limit, 18),
        excludeIds: params?.excludeProductIds,
      }
    );
    const items = res?.products || [];
    const spotProds = new Set(params?.spotlightProductIds || []);
    const spotCats = new Set(params?.spotlightCategoryIds || []);
    items.sort((a, b) => {
      const sa =
        (spotProds.has(a.id) ? 45 : 0) +
        (a.category_id && spotCats.has(a.category_id) ? 25 : 0) +
        Math.min(18, Math.floor(a.stock / 3));
      const sb =
        (spotProds.has(b.id) ? 45 : 0) +
        (b.category_id && spotCats.has(b.category_id) ? 25 : 0) +
        Math.min(18, Math.floor(b.stock / 3));
      return sb - sa;
    });
    return items.slice(0, limit);
  } catch (err) {
    console.warn('[Assistant Featured] search_products_for_assistant RPC unavailable:', err);
    return [];
  }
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

export async function findBestProductForSizeChart(
  hint: string,
  recentProducts?: Array<{ id: string; name: string }>
): Promise<{ id: string; name: string } | null> {
  const cleanHint = (extractSizeChartTopic(hint) || hint || '').trim();
  if (!cleanHint || cleanHint.length < 2) return null;

  // 1. Instant Session-Memory Fuzzy Check (0ms, zero DB query — handles "litttle mist" right after seeing "Little Mister"!)
  if (Array.isArray(recentProducts) && recentProducts.length > 0) {
    let bestMem: { id: string; name: string; score: number } | null = null;
    for (const rp of recentProducts) {
      if (!rp?.id || !rp?.name) continue;
      const sc = scoreFuzzyProductMatch(cleanHint, rp.name);
      if (sc > 0 && (!bestMem || sc > bestMem.score)) {
        bestMem = { id: rp.id, name: rp.name, score: sc };
      }
    }
    if (bestMem && bestMem.score >= 7) {
      return { id: bestMem.id, name: bestMem.name };
    }
  }

  // 2. Indexed Store Search Engine (Postgres FTS + pg_trgm)
  try {
    const searchRes = await searchAssistantProducts({
      rawQuery: cleanHint,
      limit: 6,
    });
    let bestSearch: { id: string; name: string; score: number } | null = null;
    for (const p of searchRes.products || []) {
      const sc = scoreFuzzyProductMatch(cleanHint, p.name);
      if (sc > 0 && (!bestSearch || sc > bestSearch.score)) {
        bestSearch = { id: p.id, name: p.name, score: sc };
      }
    }
    if (bestSearch && bestSearch.score >= 7) {
      return { id: bestSearch.id, name: bestSearch.name };
    }
  } catch {}

  // 3. Typo-Collapsed Prefix Lookup (handles severe typos like "litttle mist" even on fresh chat with 0 memory!)
  const tokens = cleanHint
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .map((t) => normalizeRepeatedChars(t))
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return null;

  const firstPrefix = tokens[0].slice(0, Math.min(4, tokens[0].length));
  const { data: candidates } = await supabaseAdmin
    .from('products')
    .select('id, name')
    .eq('is_active', true)
    .is('deleted_at', null)
    .ilike('name', `%${firstPrefix}%`)
    .limit(20);

  let bestCand: { id: string; name: string; score: number } | null = null;
  for (const c of candidates || []) {
    const sc = scoreFuzzyProductMatch(cleanHint, c.name);
    if (sc > 0 && (!bestCand || sc > bestCand.score)) {
      bestCand = { id: c.id, name: c.name, score: sc };
    }
  }
  return bestCand && bestCand.score >= 7 ? { id: bestCand.id, name: bestCand.name } : null;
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

export async function fetchAssistantSizeChart(
  query?: string,
  audience?: string | null
): Promise<AssistantSizeChartDTO | null> {
  const guides = await getSizeGuides();
  if (!guides || guides.length === 0) return null;
  const q = (query || '').toLowerCase().trim();
  const aud = (audience || '').toLowerCase().trim();
  const isKidsAudience = aud === 'boys' || aud === 'girls' || aud === 'kids' || /\b(boys?|girls?|kids?|child|bacha|bachi|\d{1,2}\s*[-–]\s*\d{1,2}y|\d{1,2}y)\b/i.test(q);
  const isAdultAudience = aud === 'men' || aud === 'women' || /\b(men|women|adult|ladies|gents)\b/i.test(q);
  if (!q && !aud) return null;

  // Exclude generic words so a specific product/category NEVER falsely matches an unrelated guide via "kids"/"winter"/"set"
  const genericWords = new Set([
    'size', 'chart', 'guide', 'kids', 'boys', 'girls', 'men', 'women', 'unisex',
    'winter', 'summer', 'fleece', 'cotton', 'for', 'the', 'and', 'with', 'set', 'premium', 'quality',
  ]);
  const tokens = q
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !genericWords.has(t));

  // Score by audience safety first (NEVER return Adult S-XL chart in a kids chat!), then exact/token overlap
  let bestGuide: (typeof guides)[number] | null = null;
  let bestScore = 0;
  for (const g of guides) {
    const nameL = g.name.toLowerCase();
    const rowsText = JSON.stringify(g.chart_data || []).toLowerCase();
    const guideLooksAdult = /\b(adult|men|women|ladies|gents)\b/i.test(nameL) || (/\b(xl|xxl|2xl)\b/i.test(rowsText) && !/\b\d{1,2}\s*[-–]\s*\d{1,2}\s*y/i.test(rowsText));
    const guideLooksKids = /\b(kids?|boys?|girls?|junior|child)\b/i.test(nameL) || /\b\d{1,2}\s*[-–]\s*\d{1,2}\s*y/i.test(rowsText);

    if (isKidsAudience && guideLooksAdult && !guideLooksKids) continue;
    if (isAdultAudience && guideLooksKids && !guideLooksAdult) continue;

    let score = 0;
    if (q && (q.includes(nameL) || nameL.includes(q))) score += 20;
    for (const tok of tokens) {
      if (nameL.includes(tok)) score += 6;
    }
    if (isKidsAudience && guideLooksKids) score += 4;
    if (isAdultAudience && guideLooksAdult) score += 4;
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
