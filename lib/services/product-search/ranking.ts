import { ProductSearchResult, SearchRankWeights, DEFAULT_SEARCH_WEIGHTS, ParsedAgeQuery } from './types';
import { parseAgeQuery, ageMatchesQuery, extractProductAgeRange, tokenizeQuery, normalizeQuery } from './normalization';
import { expandSynonyms } from '@/components/store/shop-page/searchSynonyms';

// Standalone garment keywords: when searched WITHOUT combo terms (set/tracksuit/coord),
// standalone matching items should rank above multi-piece sets & variant-only mentions.
const SINGLE_GARMENT_TERMS = new Set([
  'trouser', 'trousers', 'pant', 'pants', 'sweatpant', 'sweatpants',
  'jogger', 'joggers', 'trackpant', 'trackpants', 'pyjama', 'pyjamas',
  'pajama', 'pajamas', 'shalwar', 'lower', 'bottom', 'bottoms',
  'jeans', 'short', 'shorts', 'legging', 'leggings',
  'shirt', 'shirts', 'tshirt', 't-shirt', 'polo', 'top', 'tops',
  'hoodie', 'hoodies', 'sweatshirt', 'sweatshirts', 'pullover', 'jumper',
  'jacket', 'jackets', 'coat', 'coats', 'frock', 'frocks', 'dress', 'dresses',
]);

const COMBO_QUERY_TERMS = new Set([
  'set', 'sets', 'tracksuit', 'tracksuits', 'coord', 'co-ord',
  'suit', 'suits', '2pc', '3pc', 'piece', 'joda', 'jora', 'combo',
]);

const COMBO_PRODUCT_RE =
  /\b(tracksuit|tracksuits|co-?ord|coord|2\s*piece|3\s*piece|suit|set)\b/i;
const TWO_PIECE_CONNECTOR_RE =
  /\b(sweatshirt|hoodie|t-?shirt|shirt|top)\s+(&|and|with)\s+/i;

export function calculateSearchScore(
  product: ProductSearchResult,
  query: string,
  parsedAge: ParsedAgeQuery,
  weights: SearchRankWeights = DEFAULT_SEARCH_WEIGHTS
): { score: number; matched_fields: string[] } {
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return { score: 0, matched_fields: [] };

  const name = product.name.toLowerCase();
  const shortDesc = (product.short_description || '').toLowerCase();
  const longDesc = (product.description || '').toLowerCase();
  const sku = (product.sku || '').toLowerCase();
  const tags = product.tags.map((t) => t.toLowerCase());
  const categoryNames = [
    product.category?.name,
    ...(product.product_categories || []).map((pc) => pc.category?.name),
  ]
    .filter((c): c is string => Boolean(c && c.trim()))
    .map((c) => c.toLowerCase());

  const variantText = product.variants
    .filter((v) => v.active)
    .map((v) => [v.color, v.size, v.material, v.custom_value, v.sku].filter(Boolean).join(' '))
    .join(' ')
    .toLowerCase();

  let score = 0;
  let titleScore = 0;
  const matched_fields: string[] = [];

  for (const token of tokens) {
    if (token.length < 2) continue;
    const escaped = escapeRegExp(token);
    const isExactWord = new RegExp(`\\b${escaped}\\b`, 'i').test(name);
    const isStemWord = new RegExp(`\\b${escaped}(s|es)?\\b`, 'i').test(name);
    const isWordStart = new RegExp(`\\b${escaped}`, 'i').test(name);

    let tokenTitlePts = 0;
    // 1. Direct Title Matches (exact -> prefix -> exact word -> singular/plural -> word-start -> synonym -> partial)
    if (name === token) {
      tokenTitlePts = weights.titleExact;
      matched_fields.push('title:exact');
    } else if (name.startsWith(token)) {
      tokenTitlePts = weights.titlePrefix;
      matched_fields.push('title:prefix');
    } else if (isExactWord) {
      tokenTitlePts = weights.titleKeyword;
      matched_fields.push('title:keyword');
    } else if (isStemWord) {
      tokenTitlePts = Math.round(weights.titleKeyword * 0.94);
      matched_fields.push('title:stem');
    } else if (isWordStart) {
      tokenTitlePts = Math.round(weights.titleKeyword * 0.72);
      matched_fields.push('title:word-start');
    } else {
      // Check synonym match in product title (e.g. "trouser" -> "sweatpants", "jogger", "track pants")
      const synonyms = expandSynonyms(token).filter((s) => s !== token && s.length >= 3);
      const matchedSynonym = synonyms.some((syn) => {
        const synEsc = escapeRegExp(syn);
        return new RegExp(`\\b${synEsc}(s|es)?\\b`, 'i').test(name);
      });
      if (matchedSynonym) {
        tokenTitlePts = Math.round(weights.titleKeyword * 0.8);
        matched_fields.push('title:synonym');
      } else if (name.includes(token) && token.length >= 4) {
        tokenTitlePts = weights.titlePartial;
        matched_fields.push('title:partial');
      }
    }
    score += tokenTitlePts;
    titleScore += tokenTitlePts;

    // 2. Category match (direct + synonyms, across primary & linked categories)
    const directCatMatch = categoryNames.some((c) => new RegExp(`\\b${escaped}(s|es)?\\b`, 'i').test(c));
    if (directCatMatch) {
      score += weights.category;
      matched_fields.push('category');
    } else {
      const catSynonyms = expandSynonyms(token).filter((s) => s !== token && s.length >= 3);
      if (catSynonyms.some((syn) => categoryNames.some((c) => new RegExp(`\\b${escapeRegExp(syn)}`, 'i').test(c)))) {
        score += Math.round(weights.category * 0.8);
        matched_fields.push('category:synonym');
      }
    }

    // 3. SKU exact / prefix match (high priority for exact SKU searches)
    if (sku === token || (sku && sku.startsWith(token))) {
      score += weights.sku;
      matched_fields.push('sku');
    } else if (sku && sku.includes(token) && token.length >= 3) {
      score += Math.round(weights.sku * 0.5);
      matched_fields.push('sku:partial');
    }

    // 4. Tags match
    if (tags.some((t) => new RegExp(`\\b${escaped}(s|es)?`, 'i').test(t))) {
      score += weights.tags;
      matched_fields.push('tags');
    } else if (token.length >= 4 && tags.some((t) => t.includes(token))) {
      score += Math.round(weights.tags * 0.5);
      matched_fields.push('tags:partial');
    }

    // 5. Short description match
    if (new RegExp(`\\b${escaped}`, 'i').test(shortDesc)) {
      score += weights.short_description;
      matched_fields.push('short_desc');
    } else if (token.length >= 4 && shortDesc.includes(token)) {
      score += Math.round(weights.short_description * 0.5);
      matched_fields.push('short_desc:partial');
    }

    // 6. Variant match (secondary to main title/category match)
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(variantText)) {
      score += weights.variantExact;
      matched_fields.push('variant:exact');
    } else if (new RegExp(`\\b${escaped}`, 'i').test(variantText) || (token.length >= 4 && variantText.includes(token))) {
      score += weights.variantPartial;
      matched_fields.push('variant:partial');
    }

    // 7. Long description match (lowest weight)
    if (token.length >= 4 && longDesc.includes(token)) {
      score += weights.long_description;
      matched_fields.push('long_desc');
    }
  }

  // Main-Item Focus: when user searches a single garment type (e.g. "Trouser", "Hoodie", "Shirt")
  // without asking for a Set / Tracksuit, prioritize standalone items ahead of multi-piece combos.
  const isSingleGarmentQuery = tokens.some((t) => SINGLE_GARMENT_TERMS.has(t));
  const queryWantsCombo = tokens.some((t) => COMBO_QUERY_TERMS.has(t));

  if (isSingleGarmentQuery && !queryWantsCombo && score > 0) {
    const isComboProduct = COMBO_PRODUCT_RE.test(name) || TWO_PIECE_CONNECTOR_RE.test(name);
    if (isComboProduct) {
      score = Math.max(1, Math.round(score * 0.55));
      matched_fields.push('combo:demoted');
    } else if (titleScore > 0) {
      score += 100;
      matched_fields.push('main:item');
    }
  }

  // Age matching bonus
  const productAge = extractProductAgeRange(product);
  if (productAge) {
    const ageMatch = ageMatchesQuery(productAge.min, productAge.max, parsedAge);
    if (ageMatch.exact) {
      score += weights.ageExact;
      matched_fields.push('age:exact');
    } else if (ageMatch.compatible) {
      score += weights.ageCompatible;
      matched_fields.push('age:compatible');
    }
  }

  return { score, matched_fields: [...new Set(matched_fields)] };
}

export function rankSearchResults(
  products: ProductSearchResult[],
  query: string,
  weights?: SearchRankWeights
): ProductSearchResult[] {
  const parsedAge = parseAgeQuery(query);
  const normalizedQuery = normalizeQuery(query);

  return products
    .map((product) => {
      const { score, matched_fields } = calculateSearchScore(product, normalizedQuery, parsedAge, weights);
      return { ...product, score, matched_fields };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.is_featured !== a.is_featured) return b.is_featured ? 1 : -1;
      if ((b.stock > 0) !== (a.stock > 0)) return b.stock > 0 ? 1 : -1;
      return 0;
    });
}

function escapeRegExp(string: string): string {
  return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildSearchTsVector(product: {
  name?: string;
  short_description?: string;
  description?: string;
  sku?: string;
  tags?: string[];
  category?: { name?: string };
  variants?: Array<{
    active?: boolean;
    color?: string;
    size?: string;
    material?: string;
    custom_value?: string;
    sku?: string;
  }>;
}): string {
  const parts: string[] = [];

  if (product.name) parts.push(product.name);
  if (product.short_description) parts.push(product.short_description);
  if (product.description) parts.push(product.description);
  if (product.sku) parts.push(product.sku);
  if (product.tags?.length) parts.push(product.tags.join(' '));
  if (product.category?.name) parts.push(product.category.name);

  if (product.variants?.length) {
    const variantParts = product.variants
      .filter((v) => v.active)
      .map((v) => [v.color, v.size, v.material, v.custom_value, v.sku].filter(Boolean).join(' '))
      .join(' ');
    if (variantParts) parts.push(variantParts);
  }

  return parts.join(' ');
}
