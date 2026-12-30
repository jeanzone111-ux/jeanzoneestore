import type { AssistantProductDTO } from './assistant-tools';

export type SizeUnit = 'months' | 'years' | 'inches' | 'alpha' | 'numeric';

export interface SizeSpec {
  raw: string;
  unit: SizeUnit;
  min: number;
  max: number;
  alphaToken?: string;
}

export interface ParsedSubQuery {
  key: string;
  label: string;
  rawClause: string;
  q: string;
  colors: string[];
  sizeSpecs: SizeSpec[];
  minPrice: number | null;
  maxPrice: number | null;
  saleOnly: boolean;
  strictOnly: boolean;
  audience: 'boys' | 'girls' | 'men' | 'women' | null;
  isNamedItemQuery: boolean;
}

export interface RpcSearchQueryPayload {
  key: string;
  q: string;
  colors?: string[];
  size_tokens?: string[];
  min_price?: number | null;
  max_price?: number | null;
  sale_only?: boolean;
  in_stock_only?: boolean;
  exclude_ids?: string[];
  limit?: number;
  offset?: number;
}

export interface RpcSearchRow {
  query_key: string;
  total_matched: number;
  has_more: boolean;
  items: Array<Record<string, unknown>>;
}

export type SubQueryStockStatus =
  | 'exact_in_stock'
  | 'requested_variant_oos'
  | 'product_oos'
  | 'not_found';

export interface BatchedSubQueryResult {
  key: string;
  label: string;
  query: ParsedSubQuery;
  totalMatched: number;
  hasMore: boolean;
  status: SubQueryStockStatus;
  products: AssistantProductDTO[];
  primaryProductName?: string;
  requestedSizeLabel?: string;
  matchedInStockSizes: string[];
  matchedOosSizes: string[];
  alternativeInStockSizes: string[];
  summaryLine: string;
}

export type SearchRpcRunner = (
  queries: RpcSearchQueryPayload[]
) => Promise<{ data: RpcSearchRow[] | null; error: { message?: string; code?: string } | null }>;

// Universal linguistic-only mappings (NO store-specific products, garments, or brands!)
// Store-specific product synonyms live strictly in that store's `assistant_training` DB table / JSON Brain.
const UNIVERSAL_LINGUISTIC_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\b(blk|blak|kala|kali|siyah)\b/gi, 'black'],
  [/\b(wht|whit|safed|saafed)\b/gi, 'white'],
  [/\b(blu|neela|neeli)\b/gi, 'blue'],
  [/\b(pnk|gulabi)\b/gi, 'pink'],
  [/\b(rd|laal|lal)\b/gi, 'red'],
  [/\b(grn|hara|sabz)\b/gi, 'green'],
  [/\b(ylw|peela|pila)\b/gi, 'yellow'],
  [/\b(brwn|bhoora)\b/gi, 'brown'],
  [/\b(gry|slaty)\b/gi, 'grey'],
  [/\b(beta|bety|bete|larka|larke|boy|boys|bacha)\b/gi, 'boys'],
  [/\b(beti|betiya|larki|guriya|girl|girls|bachi)\b/gi, 'girls'],
  [/\b(mard|gents|men|mens|man)\b/gi, 'men'],
  [/\b(ladies|women|womens|woman|aurat)\b/gi, 'women'],
  [/\b(sal|saal|yr|yrs|ye|year|years)\b/gi, 'y'],
  [/\b(months?|mos?|mahine|maheene|mahina)\b/gi, 'm'],
  [/\b(inches?|inch)\b/gi, 'in'],
];

const UNIVERSAL_COLORS = new Set([
  'black', 'white', 'blue', 'navy', 'red', 'pink', 'green', 'olive', 'yellow',
  'brown', 'grey', 'gray', 'beige', 'maroon', 'burgundy', 'purple', 'orange',
  'cream', 'gold', 'silver', 'teal', 'peach', 'khaki', 'charcoal', 'coral',
  'sage', 'mustard', 'lavender', 'rose', 'copper', 'bronze', 'titanium',
]);

export const UNIVERSAL_STOP_WORDS = new Set([
  'mera', 'meri', 'mere', 'ka', 'ki', 'ke', 'ko', 'k', 'h', 'hai', 'hain', 'ho', 'he',
  'all', 'article', 'articles', 'dikao', 'dikhao', 'dikha', 'dikhaen', 'show', 'me',
  'kia', 'kya', 'avable', 'available', 'avl', 'please', 'pls', 'plz', 'ji', 'bhai',
  'for', 'chahye', 'chahiye', 'chaye', 'want', 'need', 'the', 'a', 'an', 'in', 'of',
  'with', 'and', 'or', 'color', 'colour', 'size', 'sizes', 'price', 'rate', 'kitne',
  'kitna', 'items', 'item', 'batao', 'bataen', 'mujhe', 'aur', 'more', 'other',
  'options', 'under', 'below', 'max', 'upto', 'budget', 'tak', 'kam', 'range', 'rs',
  'pkr', 'se', 'to', 'less', 'than', 'mei', 'mein', 'mn', 'kro', 'karo', 'krdo', 'kardo',
  'only', 'sirf', 'just', 'bhi', 'koii', 'koi', 'kuch', 'wala', 'wali', 'wale',
  'is', 'are', 'am', 'was', 'were', 'be', 'been', 'do', 'does', 'did', 'have', 'has',
  'had', 'can', 'could', 'will', 'would', 'you', 'your', 'we', 'our', 'this', 'that',
  'these', 'those', 'they', 'them', 'their', 'there', 'here', 'any', 'some', 'many',
  'much', 'avail', 'aval', 'availble', 'stock', 'instock', 'ye', 'yeh', 'wo', 'woh',
  'sab', 'sub', 'sary', 'saare', 'konsa', 'kaunsa', 'konse', 'kaunse', 'mil', 'milega',
  'milenge', 'find', 'search', 'looking', 'buy', 'get', 'give', 'tell', 'about',
  'y', 'm', 'in',
]);

const ALPHA_SIZES = new Set(['xxs', 'xs', 's', 'm', 'l', 'xl', 'xxl', '2xl', '3xl', '4xl', 'free', 'onesize']);

export function normalizeUniversalText(
  raw: string,
  customSynonyms: Array<{ input_text: string; output_text: string }> = []
): string {
  let text = raw.toLowerCase().trim();
  // 1) Store-configured synonyms ALWAYS run first (multi-store universal!)
  for (const syn of customSynonyms) {
    const target = (syn.output_text || '').trim().toLowerCase();
    if (!target) continue;
    const inputs = (syn.input_text || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    for (const inp of inputs) {
      const escaped = inp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), target);
    }
  }
  // 2) Universal linguistic-only normalization (colors, audience, units — zero garments/brands)
  for (const [rx, replacement] of UNIVERSAL_LINGUISTIC_REPLACEMENTS) {
    text = text.replace(rx, replacement);
  }
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Unit-safe size/age parser for BOTH customer queries and DB variant labels.
 * STRICT UNIT ISOLATION:
 * - Months (`12-18m`, `6m`) NEVER match Years >= 3 (`11-12y`) or Inches (`18 in`)!
 * - Years (`2y`, `10y`, `12y`) NEVER match Months < 12 or Inches!
 * - Inches (`28 in`, `32"`) NEVER match Years or Months!
 */
export function parseSizeSpecsFromText(normalizedText: string): SizeSpec[] {
  const specs: SizeSpec[] = [];
  const seen = new Set<string>();
  const push = (spec: SizeSpec) => {
    const k = `${spec.unit}:${spec.min}:${spec.max}:${spec.alphaToken || ''}`;
    if (!seen.has(k)) {
      seen.add(k);
      specs.push(spec);
    }
  };

  // 1. Month ranges & single months: 3-6m, 12-18m, 12 to 18 m, 18m
  for (const m of normalizedText.matchAll(/\b(\d{1,2})\s*(?:-|to|se)\s*(\d{1,2})\s*m\b/gi)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a >= 0 && b <= 36 && b >= a) {
      push({ raw: `${a}-${b}m`, unit: 'months', min: a, max: b });
    }
  }
  for (const m of normalizedText.matchAll(/(?<!-)\b(\d{1,2})\s*m\b(?!\s*(?:-|to|se))/gi)) {
    const v = Number(m[1]);
    if (v >= 0 && v <= 36) {
      const alreadyInRange = specs.some((s) => s.unit === 'months' && v >= s.min && v <= s.max);
      if (!alreadyInRange) push({ raw: `${v}m`, unit: 'months', min: v, max: v });
    }
  }

  // 2. Year ranges & single years: 2-3y, 9-10y, 10y, 2y, 12y
  for (const m of normalizedText.matchAll(/\b(\d{1,2})\s*(?:-|to|se)\s*(\d{1,2})\s*y\b/gi)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a >= 0 && b <= 18 && b >= a) {
      push({ raw: `${a}-${b}y`, unit: 'years', min: a, max: b });
    }
  }
  for (const m of normalizedText.matchAll(/(?<!-)\b(\d{1,2})\s*y\b(?!\s*(?:-|to|se))/gi)) {
    const v = Number(m[1]);
    if (v >= 1 && v <= 18) {
      const alreadyInRange = specs.some((s) => s.unit === 'years' && v >= s.min && v <= s.max);
      if (!alreadyInRange) push({ raw: `${v}y`, unit: 'years', min: v, max: v });
    }
  }

  // 3. Inches / waist: 28 in, 30", waist 32
  for (const m of normalizedText.matchAll(/\b(\d{2})\s*(?:in|")\b|\bwaist\s*(\d{2})\b/gi)) {
    const v = Number(m[1] || m[2]);
    if (v >= 14 && v <= 60) {
      push({ raw: `${v}in`, unit: 'inches', min: v, max: v });
    }
  }

  // 4. Explicit alpha sizes (only when unambiguous — avoids single-letter 'm'/'s' noise unless paired with 'size')
  for (const m of normalizedText.matchAll(/\b(xxs|xs|xl|xxl|2xl|3xl|4xl)\b|\bsize\s+(s|m|l)\b/gi)) {
    const tok = (m[1] || m[2] || '').toLowerCase();
    if (tok && ALPHA_SIZES.has(tok)) {
      push({ raw: tok.toUpperCase(), unit: 'alpha', min: 0, max: 0, alphaToken: tok });
    }
  }

  return specs;
}

/**
 * Parse a single DB variant size label (e.g. "9-10y", "2-3y", "12-18m", "3-4", "28", "XL", "2.4").
 */
export function parseVariantSizeLabel(rawSize: string | null | undefined): SizeSpec | null {
  const s = (rawSize || '').trim().toLowerCase();
  if (!s) return null;

  // Months: "3-6m", "12-18 months", "18m"
  const mRange = s.match(/^(\d{1,2})\s*-\s*(\d{1,2})\s*(?:m|mo|mos|month|months)\b/);
  if (mRange) {
    return { raw: rawSize!, unit: 'months', min: Number(mRange[1]), max: Number(mRange[2]) };
  }
  const mSingle = s.match(/^(\d{1,2})\s*(?:m|mo|mos|month|months)\b/);
  if (mSingle) {
    const v = Number(mSingle[1]);
    return { raw: rawSize!, unit: 'months', min: v, max: v };
  }

  // Years: "2-3y", "9-10 years", "11-12y", or bare small age range "3-4" (<= 16)
  const yRange = s.match(/^(\d{1,2})\s*-\s*(\d{1,2})\s*(?:y|yr|yrs|year|years)?$/);
  if (yRange) {
    const a = Number(yRange[1]);
    const b = Number(yRange[2]);
    if (a >= 0 && b <= 18 && b >= a) {
      return { raw: rawSize!, unit: 'years', min: a, max: b };
    }
  }
  const ySingle = s.match(/^(\d{1,2})\s*(?:y|yr|yrs|year|years)\b/);
  if (ySingle) {
    const v = Number(ySingle[1]);
    return { raw: rawSize!, unit: 'years', min: v, max: v };
  }

  // Inches / waist / trouser numeric length (e.g., "20", "28", "34", "28 in")
  const inMatch = s.match(/^(\d{2})\s*(?:in|inch|inches|")?$/);
  if (inMatch) {
    const v = Number(inMatch[1]);
    if (v >= 16 && v <= 56) {
      return { raw: rawSize!, unit: 'inches', min: v, max: v };
    }
  }

  // Alpha sizes
  if (ALPHA_SIZES.has(s)) {
    return { raw: rawSize!, unit: 'alpha', min: 0, max: 0, alphaToken: s };
  }

  // Decimal/numeric store sizes (e.g. bangle "2.4", ring "7", shoe "42", storage "128gb")
  const numMatch = s.match(/^(\d+(?:\.\d+)?)$/);
  if (numMatch) {
    const v = Number(numMatch[1]);
    return { raw: rawSize!, unit: 'numeric', min: v, max: v };
  }

  return null;
}

/**
 * Unit-safe match score between a customer's requested SizeSpec and a DB variant's SizeSpec.
 * Returns 0 if incompatible (NEVER mixes months with years >= 3 or inches!).
 */
export function scoreVariantSizeMatch(req: SizeSpec, variant: SizeSpec): number {
  if (req.unit === 'months') {
    if (variant.unit === 'months') {
      if (req.min === variant.min && req.max === variant.max) return 100;
      if (req.min <= variant.max && req.max >= variant.min) return 85;
      return 0;
    }
    // Soft bridge ONLY when months (12–24m) correspond to 1-2y (NEVER 11-12y or 18 in!)
    if (variant.unit === 'years') {
      const vMinM = variant.min * 12;
      const vMaxM = variant.max * 12;
      if (req.min >= 12 && req.max <= 24 && req.min <= vMaxM && req.max >= vMinM && variant.max <= 2) {
        return 65;
      }
    }
    return 0;
  }

  if (req.unit === 'years') {
    if (variant.unit === 'years') {
      if (req.min === variant.min && req.max === variant.max) return 100;
      // Exact single requested age (e.g. 2y -> prefers 2-3y [95] over 1-2y [80]; 10y -> 10-11y [95] / 9-10y [85])
      if (req.min === req.max) {
        if (variant.min === req.min) return 95;
        if (variant.max === req.min) return 85;
        if (req.min > variant.min && req.min < variant.max) return 88;
      } else if (req.min <= variant.max && req.max >= variant.min) {
        return 82;
      }
      return 0;
    }
    // Soft bridge for 1y -> 12-18m / 12-24m ONLY
    if (variant.unit === 'months' && req.min <= 2 && req.max <= 2) {
      if (variant.min <= req.max * 12 && variant.max >= req.min * 12) return 60;
    }
    return 0;
  }

  if (req.unit === 'inches') {
    if (variant.unit === 'inches' && req.min <= variant.max && req.max >= variant.min) return 100;
    return 0;
  }

  if (req.unit === 'alpha') {
    if (variant.unit === 'alpha' && req.alphaToken === variant.alphaToken) return 100;
    return 0;
  }

  if (req.unit === 'numeric' && variant.unit === 'numeric') {
    if (Math.abs(req.min - variant.min) < 0.001) return 100;
  }

  return 0;
}

function isPureColorList(clause: string, knownColors: Set<string>): boolean {
  const words = clause
    .replace(/[^a-z\s]/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w && !UNIVERSAL_STOP_WORDS.has(w));
  return words.length > 0 && words.every((w) => knownColors.has(w));
}

function isPureSizeClause(clause: string): boolean {
  const cleaned = clause.replace(/\b\d{1,2}\s*(?:-\s*\d{1,2})?\s*(?:y|m|in)\b/gi, '').trim();
  const words = cleaned.split(/\s+/).filter((w) => w && !UNIVERSAL_STOP_WORDS.has(w));
  return words.length === 0;
}

/**
 * Splits a compound multi-item customer message into structured sub-queries.
 * Keeps multi-color ("red and black") and multi-age ("9 and 10y") in ONE clause,
 * while splitting distinct items ("miu 10y and barbie 2y and milano 2y and jeans black h kia and red boy 12y")
 * into 5 independent sub-queries executed in ONE batched Postgres RPC call!
 */
export function parseMultiItemQueries(
  rawMessage: string,
  options?: {
    customSynonyms?: Array<{ input_text: string; output_text: string }>;
    storeColors?: string[];
  }
): ParsedSubQuery[] {
  const knownColors = new Set<string>([
    ...UNIVERSAL_COLORS,
    ...(options?.storeColors || []).map((c) => c.trim().toLowerCase()).filter((c) => c.length >= 2),
  ]);

  // Split cautiously on conjunctions / commas / Urdu 'اور'
  const rawParts = rawMessage
    .split(/\s*(?:,|،|\+|&|\band\b|\baur\b|\bplus\b|اور)\s*/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  // Re-merge fragments that are pure color OR-extensions ("red" + "black") or pure age OR-extensions ("9" + "10y")
  const mergedClauses: string[] = [];
  for (const part of rawParts) {
    const normPart = normalizeUniversalText(part, options?.customSynonyms);
    const prev = mergedClauses[mergedClauses.length - 1];
    if (prev) {
      const normPrev = normalizeUniversalText(prev, options?.customSynonyms);
      const partIsColorOnly = isPureColorList(normPart, knownColors);
      const prevIsColorOnly = isPureColorList(normPrev, knownColors);
      const partFirstWord = normPart.split(/\s+/)[0] || '';
      const partStartsWithColor = knownColors.has(partFirstWord);
      const prevEndsWithColor = isPureColorList(normPrev.split(/\s+/).slice(-1).join(' '), knownColors);
      const partIsBareNumberOrSize = /^\d{1,2}\s*[ym]?$/i.test(normPart) || isPureSizeClause(normPart);
      const prevIsBareNumber = /^\d{1,2}$/.test(normPrev);

      if (
        (partIsColorOnly && prevEndsWithColor) ||
        (prevIsColorOnly && partStartsWithColor) ||
        (partIsBareNumberOrSize && prevIsBareNumber)
      ) {
        mergedClauses[mergedClauses.length - 1] = `${prev} ${part}`;
        continue;
      }
      // If part has ONLY a color and prev has item+color ("girls red" + "black"), keep together as OR color filter
      if (partIsColorOnly && normPrev.split(/\s+/).some((w) => knownColors.has(w))) {
        mergedClauses[mergedClauses.length - 1] = `${prev} ${part}`;
        continue;
      }
    }
    mergedClauses.push(part);
  }

  const finalClauses = mergedClauses.length > 0 ? mergedClauses.slice(0, 8) : [rawMessage.trim()];

  return finalClauses.map((rawClause, idx) => {
    const norm = normalizeUniversalText(rawClause, options?.customSynonyms);
    const sizeSpecs = parseSizeSpecsFromText(norm);

    // Strip size tokens & budget phrases before extracting text search keywords
    let stripped = norm
      .replace(/\b\d{1,2}\s*(?:-|to|se)\s*\d{1,2}\s*[ym]\b/gi, ' ')
      .replace(/\b\d{1,2}\s*[ym]\b/gi, ' ')
      .replace(/\b\d{2}\s*(?:in|")\b/gi, ' ');

    let minPrice: number | null = null;
    let maxPrice: number | null = null;
    const rangeBudget = stripped.match(/\b(\d{3,6})\s*(?:-|to|se)\s*(\d{3,6})\b/);
    if (rangeBudget) {
      minPrice = Number(rangeBudget[1]);
      maxPrice = Number(rangeBudget[2]);
      stripped = stripped.replace(rangeBudget[0], ' ');
    } else {
      const underBudget = stripped.match(/\b(?:under|below|max|upto|less\s*than)\s*(?:rs\.?|pkr)?\s*(\d{3,6})\b|\b(\d{3,6})\s*(?:se\s*kam|tak)\b/);
      if (underBudget) {
        maxPrice = Number(underBudget[1] || underBudget[2]);
        stripped = stripped.replace(underBudget[0], ' ');
      }
    }

    const saleOnly = /\b(sale|discount|off|offer|clearance)\b/i.test(stripped);
    const strictOnly = /\b(only|sirf)\b/i.test(rawClause);
    const audience: ParsedSubQuery['audience'] = /\bboys\b/.test(stripped)
      ? 'boys'
      : /\bgirls\b/.test(stripped)
      ? 'girls'
      : /\bmen\b/.test(stripped)
      ? 'men'
      : /\bwomen\b/.test(stripped)
      ? 'women'
      : null;

    // Preserve Urdu script (\u0600-\u06FF) + ASCII letters/numbers/hyphens
    const rawTokens = stripped
      .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
      .split(/\s+/)
      .map((t) => t.replace(/^-+|-+$/g, ''))
      .filter(Boolean);

    const colors: string[] = [];
    const keywords: string[] = [];
    for (const tok of rawTokens) {
      if (UNIVERSAL_STOP_WORDS.has(tok)) continue;
      if (/^\d+$/.test(tok) && tok.length <= 2) continue;
      if (knownColors.has(tok)) {
        if (!colors.includes(tok)) colors.push(tok);
        continue;
      }
      if (!keywords.includes(tok)) keywords.push(tok);
    }

    // Named-item query: has at least one non-audience keyword (e.g. "miu", "barbie", "milano", "jeans", "earbuds", "کنگن")
    const nonAudienceKeywords = keywords.filter((k) => !['boys', 'girls', 'men', 'women'].includes(k));
    const isNamedItemQuery = nonAudienceKeywords.length > 0;
    const searchQ = keywords.join(' ').trim();

    const slugKey = `q_${idx}_${(searchQ || colors.join('_') || 'item').replace(/[^a-z0-9]+/gi, '_').slice(0, 24)}`;

    return {
      key: slugKey,
      label: rawClause.trim(),
      rawClause: rawClause.trim(),
      q: searchQ,
      colors,
      sizeSpecs,
      minPrice,
      maxPrice,
      saleOnly,
      strictOnly,
      audience,
      isNamedItemQuery,
    };
  });
}

function mapRpcItemToDTO(
  item: Record<string, unknown>,
  sizeSpecs: SizeSpec[],
  requestedColors: string[]
): {
  dto: AssistantProductDTO;
  matchedInStockSizes: string[];
  matchedOosSizes: string[];
  alternativeInStockSizes: string[];
  hasColorMatch: boolean;
} {
  const rawVars = Array.isArray(item.variants) ? (item.variants as Array<Record<string, unknown>>) : [];
  const basePrice = Number(item.price ?? 0);
  const baseCompare = item.compare_price != null ? Number(item.compare_price) : null;

  const variants = rawVars.map((v) => ({
    id: String(v.id || ''),
    size: v.size ? String(v.size) : null,
    color: v.color ? String(v.color) : null,
    price: v.price != null ? Number(v.price) : basePrice,
    compare_at_price: v.compare_price != null ? Number(v.compare_price) : baseCompare,
    stock: Math.max(0, Number(v.stock ?? 0)),
    active: true,
    sku: v.sku ? String(v.sku) : null,
    image_url: v.image_url ? String(v.image_url) : null,
  }));

  const sizes = Array.from(new Set(variants.map((v) => v.size).filter(Boolean))) as string[];
  const colors = Array.from(new Set(variants.map((v) => v.color).filter(Boolean))) as string[];
  const effectiveStock =
    variants.length > 0 ? variants.reduce((s, v) => s + v.stock, 0) : Math.max(0, Number(item.stock ?? 0));

  const nameLower = String(item.name || '').toLowerCase();
  const hasColorMatch =
    requestedColors.length === 0 ||
    requestedColors.some(
      (c) =>
        new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(nameLower) ||
        colors.some((vc) => new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(vc))
    );

  const matchedInStockSizes: string[] = [];
  const matchedOosSizes: string[] = [];
  const alternativeInStockSizes: string[] = [];

  let bestRecId: string | null = null;
  let bestRecScore = -1;

  for (const v of variants) {
    const vColorOk =
      requestedColors.length === 0 ||
      !v.color ||
      requestedColors.some((c) => new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(v.color!));

    if (v.stock > 0 && v.size && !alternativeInStockSizes.includes(v.size)) {
      alternativeInStockSizes.push(v.size);
    }

    if (sizeSpecs.length > 0) {
      const parsedVar = parseVariantSizeLabel(v.size);
      const sizeScore = parsedVar
        ? Math.max(...sizeSpecs.map((rs) => scoreVariantSizeMatch(rs, parsedVar)))
        : 0;
      if (sizeScore > 0 && vColorOk) {
        if (v.stock > 0) {
          if (v.size && !matchedInStockSizes.includes(v.size)) matchedInStockSizes.push(v.size);
          if (sizeScore > bestRecScore) {
            bestRecScore = sizeScore;
            bestRecId = v.id;
          }
        } else if (v.size && !matchedOosSizes.includes(v.size)) {
          matchedOosSizes.push(v.size);
        }
      }
    } else if (v.stock > 0 && vColorOk && bestRecId === null) {
      bestRecId = v.id;
    }
  }

  const dto: AssistantProductDTO = {
    id: String(item.id || ''),
    name: String(item.name || ''),
    slug: String(item.slug || ''),
    category_id: item.category_id ? String(item.category_id) : null,
    category_name: item.category_name ? String(item.category_name) : undefined,
    price: basePrice,
    compare_at_price: baseCompare,
    stock: effectiveStock,
    is_preorder: Boolean(item.is_preorder),
    image_url: String(item.image_url || ''),
    short_description: String(item.short_description || ''),
    sizes,
    colors,
    variants,
    recommended_variant_id: bestRecId,
  };

  return { dto, matchedInStockSizes, matchedOosSizes, alternativeInStockSizes, hasColorMatch };
}

/**
 * Executes an array of ParsedSubQueries in ONE batched Postgres RPC call
 * (`public.search_products_for_assistant`) and computes honest per-item stock status.
 */
export async function executeBatchedAssistantSearch(
  subQueries: ParsedSubQuery[],
  rpcRunner: SearchRpcRunner,
  opts?: {
    perQueryLimit?: number;
    excludeIds?: string[];
    offset?: number;
    currencySymbol?: string;
  }
): Promise<BatchedSubQueryResult[]> {
  if (subQueries.length === 0) return [];
  const perLimit = Math.max(1, Math.min(opts?.perQueryLimit ?? 18, 30));
  const currency = opts?.currencySymbol || 'Rs.';

  const rpcPayload: RpcSearchQueryPayload[] = subQueries.map((sq) => ({
    key: sq.key,
    q: sq.q,
    colors: sq.colors.length > 0 ? sq.colors : undefined,
    // For named items (e.g. "miu 10y"), fetch even if requested size is OOS so we can report honest OOS + available sizes!
    // For broad attribute-only queries (e.g. "red boy 12y"), require in_stock_only at SQL level and filter strict size match cleanly.
    in_stock_only: !sq.isNamedItemQuery,
    min_price: sq.minPrice,
    max_price: sq.maxPrice,
    sale_only: sq.saleOnly,
    exclude_ids: opts?.excludeIds && opts.excludeIds.length > 0 ? opts.excludeIds : undefined,
    limit: sq.sizeSpecs.length > 0 ? Math.min(30, Math.max(perLimit, 24)) : perLimit,
    offset: opts?.offset ?? 0,
  }));

  const { data, error } = await rpcRunner(rpcPayload);
  if (error) {
    throw new Error(error.message || 'search_products_for_assistant RPC failed');
  }

  const rowMap = new Map<string, RpcSearchRow>();
  for (const row of data || []) {
    rowMap.set(row.query_key, row);
  }

  return subQueries.map((sq) => {
    const rpcRow = rowMap.get(sq.key);
    const rawItems = Array.isArray(rpcRow?.items) ? rpcRow.items : [];
    const mapped = rawItems.map((it) => mapRpcItemToDTO(it, sq.sizeSpecs, sq.colors));

    const requestedSizeLabel = sq.sizeSpecs.map((s) => s.raw).join(' / ') || undefined;

    if (mapped.length === 0) {
      return {
        key: sq.key,
        label: sq.label,
        query: sq,
        totalMatched: 0,
        hasMore: false,
        status: 'not_found',
        products: [],
        requestedSizeLabel,
        matchedInStockSizes: [],
        matchedOosSizes: [],
        alternativeInStockSizes: [],
        summaryLine: `${sq.label}: Is exact query par koi product nahi mila.`,
      };
    }

    // Separate products where the requested size is IN STOCK vs products where it is OOS (or no size requested)
    const exactInStock =
      sq.sizeSpecs.length > 0
        ? mapped.filter((m) => m.matchedInStockSizes.length > 0)
        : mapped.filter((m) => m.dto.stock > 0 || m.dto.is_preorder);

    const requestedOosWithAlts =
      sq.sizeSpecs.length > 0
        ? mapped.filter((m) => m.matchedInStockSizes.length === 0 && m.alternativeInStockSizes.length > 0)
        : [];

    if (exactInStock.length > 0) {
      const top = exactInStock[0];
      const products = exactInStock.slice(0, perLimit).map((m) => m.dto);
      // Adjust totalMatched honestly when post-filtering by strict unit-safe size
      const totalMatched =
        sq.sizeSpecs.length > 0
          ? Math.max(exactInStock.length, rpcRow && rpcRow.total_matched <= rawItems.length ? exactInStock.length : exactInStock.length)
          : rpcRow?.total_matched ?? products.length;
      const sizeBit = top.matchedInStockSizes.length > 0 ? ` (${top.matchedInStockSizes.join(', ')} in stock)` : '';
      return {
        key: sq.key,
        label: sq.label,
        query: sq,
        totalMatched,
        hasMore: (opts?.offset ?? 0) + products.length < totalMatched,
        status: 'exact_in_stock',
        products,
        primaryProductName: top.dto.name,
        requestedSizeLabel,
        matchedInStockSizes: top.matchedInStockSizes,
        matchedOosSizes: top.matchedOosSizes,
        alternativeInStockSizes: top.alternativeInStockSizes,
        summaryLine: `${sq.label}: Available (${exactInStock.length} match${exactInStock.length > 1 ? 'es' : ''}) — ${top.dto.name} (${currency} ${top.dto.price.toLocaleString()})${sizeBit}.`,
      };
    }

    // Named item found, but requested size is OUT OF STOCK -> honestly report OOS + real available sizes!
    if (requestedOosWithAlts.length > 0) {
      const top = requestedOosWithAlts[0];
      const products = requestedOosWithAlts.slice(0, perLimit).map((m) => m.dto);
      const oosBit = top.matchedOosSizes.length > 0 ? top.matchedOosSizes.join(', ') : requestedSizeLabel || 'requested size';
      const altBit = top.alternativeInStockSizes.slice(0, 6).join(', ');
      return {
        key: sq.key,
        label: sq.label,
        query: sq,
        totalMatched: products.length,
        hasMore: false,
        status: 'requested_variant_oos',
        products,
        primaryProductName: top.dto.name,
        requestedSizeLabel,
        matchedInStockSizes: [],
        matchedOosSizes: top.matchedOosSizes,
        alternativeInStockSizes: top.alternativeInStockSizes,
        summaryLine: `${sq.label}: ${top.dto.name} maujood hai, lekin ${oosBit} out of stock hai — abhi ${altBit} in stock hain.`,
      };
    }

    // Matched product exists but completely out of stock
    const top = mapped[0];
    return {
      key: sq.key,
      label: sq.label,
      query: sq,
      totalMatched: mapped.length,
      hasMore: false,
      status: 'product_oos',
      products: mapped.slice(0, perLimit).map((m) => m.dto),
      primaryProductName: top.dto.name,
      requestedSizeLabel,
      matchedInStockSizes: [],
      matchedOosSizes: top.matchedOosSizes,
      alternativeInStockSizes: [],
      summaryLine: `${sq.label}: ${top.dto.name} is waqt out of stock hai.`,
    };
  });
}
