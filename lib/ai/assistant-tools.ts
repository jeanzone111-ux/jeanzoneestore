import { supabaseAdmin } from '@/lib/supabase/admin';
import { unstable_cache } from 'next/cache';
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
  [/\b(pant|pnts|trousr|trouser|trousers|rousrs|rouser|trausr|trowser|pajama|sweatpant|sweatpants|bottom|bottoms|jogger|joggers)\b/gi, 'trouser'],
  [/\b(sal|saal|yr|yrs|ye|year|years)\b/gi, 'y'],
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

export function extractAgeOrSizeTokens(normalizedQuery: string): { age: number | null; sizeTokens: string[] } {
  let age: number | null = null;
  const ageMatch =
    normalizedQuery.match(/\b(\d{1,2})\s*(?:-\s*\d{1,2}\s*)?y\b/i) ||
    normalizedQuery.match(/\b(\d{1,2})\s*(?:ka|ki|ke|size|saal|sal)\b/i) ||
    normalizedQuery.match(/^\s*(\d{1,2})\s*$/);
  if (ageMatch) {
    const n = parseInt(ageMatch[1], 10);
    if (n >= 0 && n <= 18) age = n;
  }

  const sizeTokens: string[] = [];
  // Matches sizes like "2-3y", "4-5y", "28", "30", "32", "34", "xl", "xxl", "small", "medium", "large"
  const rawMatches = normalizedQuery.match(/\b(\d{1,2}-\d{1,2}y?|\d{2}\s*(?:in)?|xs|sm|md|lg|xl|xxl|2xl|3xl|small|medium|large)\b/gi);
  if (rawMatches) {
    for (const m of rawMatches) {
      const tok = m.toLowerCase().trim();
      // Avoid treating a bare child age like "11" as a 2-digit waist size if age was already detected
      if (age !== null && tok === String(age)) continue;
      sizeTokens.push(tok);
    }
  }
  return { age, sizeTokens };
}

function variantMatchesSizeOrAge(
  sizeStr: string | null | undefined,
  age: number | null,
  sizeTokens: string[]
): boolean {
  if (!sizeStr) return false;
  const s = sizeStr.toLowerCase().trim();
  const isMonthSize = /\b\d{1,2}\s*(?:[-–]\s*\d{1,2}\s*)?(?:m|mo|mos|month|months)\b/i.test(s);

  if (sizeTokens.length > 0) {
    for (const tok of sizeTokens) {
      const tokIsMonth = /\d\s*m\b/i.test(tok);
      // NEVER let a month variant (e.g. "6-12m") match a year token (e.g. "11-12y" or "12")!
      if (isMonthSize !== tokIsMonth) continue;
      if (s === tok || s.includes(tok) || tok.includes(s)) return true;
    }
  }

  if (age !== null) {
    // NEVER match a baby month size ("3-6m", "6-12m") when the customer asked for a child aged 2+ years!
    if (isMonthSize) {
      return age <= 1;
    }
    const rangeMatch = s.match(/(\d{1,2})\s*[-–to]+\s*(\d{1,2})/);
    if (rangeMatch) {
      const lo = parseInt(rangeMatch[1], 10);
      const hi = parseInt(rangeMatch[2], 10);
      // Guard against waist/inch sizes like "26-36" falsely matching child age
      if (hi <= 18 && age >= lo && age <= hi) return true;
    }
    const exactMatch = s.match(/\b(\d{1,2})\s*y\b/);
    if (exactMatch && parseInt(exactMatch[1], 10) === age) return true;
  }

  return false;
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

  const variants: AssistantVariantDTO[] = rawVariants
    .filter((v) => v.active !== false && v.is_active !== false && Number(v.stock ?? 0) > 0)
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
      stock: Number(v.stock ?? 0),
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
  const { age, sizeTokens } = params.size
    ? extractAgeOrSizeTokens(params.size)
    : { age: null, sizeTokens: [] as string[] };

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

    const matchingVariants =
      age !== null || sizeTokens.length > 0
        ? dto.variants.filter((v) => variantMatchesSizeOrAge(v.size, age, sizeTokens))
        : dto.variants;

    if ((age !== null || sizeTokens.length > 0) && matchingVariants.length === 0) continue;

    for (const v of dto.variants) {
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
}): Promise<{ products: AssistantProductDTO[]; totalMatched: number }> {
  const normalized = applySynonyms(params.rawQuery, params.customSynonyms);
  const { age, sizeTokens } = extractAgeOrSizeTokens(normalized);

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

      // Size / age match against real in-stock variants or title
      if (age !== null || sizeTokens.length > 0) {
        const hasMatchingVariant = dto.variants.some((v) =>
          variantMatchesSizeOrAge(v.size, age, sizeTokens)
        );
        const titleMatches = variantMatchesSizeOrAge(dto.name, age, sizeTokens);
        if (hasMatchingVariant) {
          score += 22;
        } else if (titleMatches && dto.variants.length === 0) {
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

      let keywordHits = 0;
      for (const tok of nonGenderTokens) {
        // Expand "trouser" to match trousers / sweatpants / cargo pants / joggers / bottoms
        const matchTokens =
          tok === 'trouser'
            ? ['trouser', 'sweatpant', 'pant', 'jogger', 'bottom', 'cargo']
            : [tok];

        const hitNameExact = matchTokens.some((mt) => nameLower.includes(mt));
        // Universal root/prefix & typo match against live DB title words (e.g. "spidermn"/"spiderman" -> "spider", "tracksuis" -> "tracksuit")
        const hitNameFuzzy =
          !hitNameExact &&
          tok.length >= 4 &&
          titleWords.some(
            (tw) =>
              (tw.length >= 4 && (tok.startsWith(tw) || tw.startsWith(tok))) ||
              (tw.length >= 5 && editDistance(tok, tw) <= (tok.length >= 7 ? 2 : 1))
          );
        const hitName = hitNameExact || hitNameFuzzy;
        const hitCat = matchTokens.some((mt) => (dto.category_name || '').toLowerCase().includes(mt));
        const hitTags = matchTokens.some((mt) => tagsText.includes(mt));
        const hitColor = dto.colors.some((c) => c.toLowerCase().includes(tok));
        // Product-type words (e.g. "jeans", "frock", "hoodie") must NEVER falsely match marketing copy in description ("pair with jeans")
        const hitHay = PRODUCT_TYPE_WORDS.has(tok)
          ? hitTags
          : matchTokens.some((mt) => haystack.includes(mt));

        if (hitName) {
          score += hitNameExact ? 14 : 11;
          keywordHits++;
          // If customer specifically asked for trousers/pants (not a tracksuit set), boost standalone bottoms!
          if (tok === 'trouser' && !/\b(tracksuit|hoodie|sweatshirt|set)\b/.test(nameLower)) {
            score += 14;
          }
        } else if (hitColor) {
          score += 11;
          keywordHits++;
        } else if (hitCat) {
          score += 10;
          keywordHits++;
          if (tok === 'trouser' && /bottom/i.test(dto.category_name || '')) score += 10;
        } else if (hitHay) {
          score += 5;
          keywordHits++;
        }
      }

      // Require majority of non-gender keywords to match when 3+ keywords given (prevents random single-word false matches)
      if (nonGenderTokens.length > 0 && keywordHits === 0) {
        return null;
      }
      if (nonGenderTokens.length >= 3 && keywordHits < Math.ceil(nonGenderTokens.length * 0.5)) {
        return null;
      }

      // Pick the exact matching in-stock variant so UI pre-selects BOTH requested color AND size!
      let recommendedVariantId: string | null = null;
      const hasSizeReq = age !== null || sizeTokens.length > 0;
      const matchesRequestedColor = (v: AssistantVariantDTO) =>
        Boolean(v.color) && nonGenderTokens.some((t) => v.color!.toLowerCase().includes(t));
      const matchesRequestedSize = (v: AssistantVariantDTO) =>
        hasSizeReq && variantMatchesSizeOrAge(v.size, age, sizeTokens);

      // 1. Prefer variant matching BOTH requested color AND size
      if (hasSizeReq && nonGenderTokens.length > 0) {
        const bothVar = dto.variants.find((v) => matchesRequestedColor(v) && matchesRequestedSize(v));
        if (bothVar) recommendedVariantId = bothVar.id;
      }
      // 2. Otherwise prefer exact requested color (so typing "Grey" highlights Grey!)
      if (!recommendedVariantId && nonGenderTokens.length > 0) {
        const colorVar = dto.variants.find((v) => matchesRequestedColor(v));
        if (colorVar) recommendedVariantId = colorVar.id;
      }
      // 3. Otherwise exact requested size
      if (!recommendedVariantId && hasSizeReq) {
        const matchedVar = dto.variants.find((v) => matchesRequestedSize(v));
        if (matchedVar) recommendedVariantId = matchedVar.id;
      }
      if (recommendedVariantId) {
        dto.recommended_variant_id = recommendedVariantId;
      }

      // Smart Recommendation Boost: favor well-stocked inventory, featured picks, and recently added arrivals!
      if (Boolean(row.is_featured)) score += 5;
      if (dto.stock > 0) {
        score += Math.min(6, Math.floor(dto.stock / 5));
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

  const limit = Math.min(params.limit ?? 3, 6);
  return {
    products: scored.slice(0, limit).map((s) => s.dto),
    totalMatched: scored.length,
  };
}

export async function getFeaturedOrBestSellerProducts(params?: {
  mode?: 'best_sellers' | 'new_arrivals' | 'sale';
  limit?: number;
  excludeProductIds?: string[];
}): Promise<AssistantProductDTO[]> {
  const rows = await getCachedCatalogSnapshot();
  const excludeSet = new Set(params?.excludeProductIds || []);
  const mode = params?.mode || 'best_sellers';

  const active = rows
    .map((row) => ({
      dto: mapProductRow(row),
      featured: Boolean(row.is_featured),
      soldCount: Number(row.sold_count ?? 0),
      createdAt: String(row.created_at || ''),
    }))
    .filter((x) => !excludeSet.has(x.dto.id) && (x.dto.is_preorder || x.dto.stock > 0))
    .filter((x) => (mode === 'sale' ? Boolean(x.dto.compare_at_price && x.dto.compare_at_price > x.dto.price) : true));

  if (mode === 'new_arrivals') {
    active.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } else {
    active.sort(
      (a, b) =>
        (b.featured ? 1 : 0) - (a.featured ? 1 : 0) ||
        b.soldCount - a.soldCount ||
        b.createdAt.localeCompare(a.createdAt)
    );
  }

  return active.slice(0, params?.limit ?? 3).map((x) => x.dto);
}

export async function searchSameCategoryRecommendation(params: {
  productId: string;
  preferredSize?: string | null;
}): Promise<AssistantProductDTO | null> {
  const { data: source } = await supabaseAdmin
    .from('products')
    .select('id, category_id, name')
    .eq('id', params.productId)
    .maybeSingle();

  if (!source?.category_id) return null;

  const { data: siblings } = await supabaseAdmin
    .from('products')
    .select('*, product_images(*), product_variants(*), categories!category_id(name, slug)')
    .eq('category_id', source.category_id)
    .eq('is_active', true)
    .is('deleted_at', null)
    .neq('id', source.id)
    .order('is_featured', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(20);

  const candidates = ((siblings || []) as unknown as Array<Record<string, unknown>>)
    .map(mapProductRow)
    .filter((p) => p.is_preorder || p.stock > 0);

  if (candidates.length === 0) return null;

  if (params.preferredSize) {
    const szLower = params.preferredSize.toLowerCase().trim();
    const sameSizeMatch = candidates.find((p) =>
      p.variants.some((v) => v.size && v.size.toLowerCase().trim() === szLower)
    );
    if (sameSizeMatch) {
      const matchedVar = sameSizeMatch.variants.find(
        (v) => v.size && v.size.toLowerCase().trim() === szLower
      );
      if (matchedVar) sameSizeMatch.recommended_variant_id = matchedVar.id;
      return sameSizeMatch;
    }
  }

  return candidates[0];
}

export async function listAssistantSizeGuideNames(): Promise<string[]> {
  const guides = await getSizeGuides();
  return (guides || []).map((g) => g.name).filter(Boolean);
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

export async function trackAssistantOrder(
  orderNumber: string,
  phone: string
): Promise<AssistantOrderDTO | null> {
  const cleanRaw = orderNumber.replace(/^#+/, '').replace(/[.,;:!?]+$/, '').trim().toUpperCase();
  const digitsOnly = cleanRaw.replace(/\D/g, '');
  const inputLast10 = phoneLast10(phone);
  const natPhone = normalizePkPhone(phone.trim());
  if (!cleanRaw || (!inputLast10 && !natPhone)) return null;

  // Match ANY order format: TV-6824, Tv6824, TV 6824, #6824, 6824
  const orFilters = [`order_number.ilike.${cleanRaw}`];
  if (digitsOnly.length >= 3) {
    orFilters.push(`order_number.ilike.%-${digitsOnly}`);
    orFilters.push(`order_number.ilike.%${digitsOnly}`);
  }

  const { data: candidates, error } = await supabaseAdmin
    .from('orders')
    .select(
      'id, order_number, status, fulfillment_status, payment_status, total, created_at, customer_phone, tracking_number, courier_name, tracking_url, access_token, items, order_items(name, variant_label, quantity)'
    )
    .is('deleted_at', null)
    .or(orFilters.join(','))
    .order('created_at', { ascending: false })
    .limit(15);

  if (error) {
    console.error('[Assistant trackAssistantOrder] DB error:', error.message);
    return null;
  }
  if (!candidates || candidates.length === 0) return null;

  // Strictly match verified customer phone across ALL formats (03xx, +923xx, 923xx, 3xx, dashes/spaces)
  const matched = candidates.find((row) => {
    const rawDb = String(row.customer_phone || '');
    const dbLast10 = phoneLast10(rawDb);
    if (inputLast10 && dbLast10 && dbLast10 === inputLast10) return true;
    const dbNorm = normalizePkPhone(rawDb);
    return Boolean(dbNorm && natPhone && dbNorm === natPhone);
  });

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

  // Live courier status lookup (PostEx) with 3.5s safe timeout so customer sees EXACT current parcel location!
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

  const trackUrl = matched.access_token
    ? `/order/${encodeURIComponent(String(matched.access_token))}`
    : trackingNum
    ? `/track-order?cn=${encodeURIComponent(trackingNum)}`
    : `/track-order?order=${encodeURIComponent(ordNum)}`;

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
