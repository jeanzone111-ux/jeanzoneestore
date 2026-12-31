/**
 * Universal AI Shopping Assistant — Intent Classification, Server-Enforced Card & Size-Chart Rules,
 * PII Masking for Analytics Logs, and Brain JSON Import Diff Engine.
 * Zero store-specific hardcoding: works for apparel, jewelry, electronics, or any store type.
 */

export type AssistantIntent =
  | 'shopping'
  | 'size_chart'
  | 'policy_info'
  | 'order_tracking'
  | 'account_cart'
  | 'complaint'
  | 'general_question'
  | 'other';

export interface IntentClassification {
  primary: AssistantIntent;
  intents: AssistantIntent[];
  /** Server-enforced law: product cards ONLY allowed when shopping intent is present */
  allowProductCards: boolean;
  /** Requested topic word when asking for a size guide (e.g. "jeans", "ring", "shoe") */
  sizeChartTopic: string | null;
}

const POLICY_RX =
  /\b(retu?r?n|retern|retarn|returns|excha?ng?e?|exchenge|refu?nd|refunds|wapis|wapsi|tabdeel|badal(?:na|wana|na)?|policy|policies|privacy|delivery\s*(?:charge|charges|fee|time|days)|shipping\s*(?:charge|charges|fee|time|days)|dc\s*kitn|cod\s*hai|cash\s*on\s*delivery|payment\s*method|easypaisa|jazzcash|bank\s*transfer|timing|timings|hours|open|address|location|shop\s*kahan|dukan|store\s*kahan|contact|whatsapp\s*number|phone\s*number|courier)\b|واپسی|ریٹرن|ایکسچینج|تبدیل|ڈیلیوری|پتہ|دکان|ٹائمنگ/i;

const TRACKING_RX =
  /\b(track|tracking|parcel|shipment|consignment|cn\s*#|order\s*(?:status|kahan|where|track|number|id)|mera\s*order|my\s*order|dispatch|deliver\s*kab)\b|آرڈر\s*ٹریک|پارسل\s*کہاں/i;

const SIZE_CHART_RX =
  /\b(siz[e]?\s*(?:char[t]?|chrt|cahrt|crt|gu?i?d[e]?|gid)|sizing\s*(?:char[t]?|chrt|gu?i?d[e]?)?|measu?re?m[e]?nts?|naa?p|chart\s*dikhao|chart\s*bhejo|konsa\s*size\s*(?:ayega|aayega|fit|sahi)|kya\s*size\s*(?:ayega|aayega|fit)|which\s*size\s*(?:fits?|should))\b|سائز\s*چارٹ|سائز\s*گائیڈ|ناپ/i;

const COMPLAINT_RX =
  /\b(complaint|complain|damaged|defective|broken|wrong\s*(?:item|size|color|colour|product|order|parcel)|missing\s*item|bad\s*quality|scam|fraud|rude|late\s*delivery|galat\s*(?:bheja|aaya|aya|mila|size|item|color|parcel|hai|h)|size\s*(?:galat|chota|bara|fit\s*nahi|issue|problem|masla|change|badal(?:na|wana)?|tabdeel)|toota|phata|kharab|shikayat|(?:excha?ng?e?|exchenge|retu?r?n|retern|retarn|wapis|wapsi|badal(?:na|wana)?|tabdeel|change)\s*(?:karna|karwana|krna|krn|kru|krun|karoon|keun|kese|kaise|karo|karni|hoga|ho)?|kya\s*kar(?:oo|u|e|o)n|kia\s*kar(?:oo|u|e|o)n)\b|شکایت|خراب|غلط|سائز\s*غلط|تبدیل/i;

const ACCOUNT_CART_RX =
  /\b(my\s*cart|view\s*cart|my\s*bag|checkout|my\s*account|login|sign\s*in|my\s*orders|order\s*history|mera\s*cart|bag\s*dikhao)\b|کارٹ|اکاؤنٹ/i;

const SHOPPING_VERB_RX =
  /\b(show|dikhao|dikha|dikhaiye|batao\s*articles|buy|chahiye|chahye|looking\s*for|need|want|search|find|recommend|suggest|best\s*seller|new\s*arrival|sale|discount|under\s*\d+|price\s*of|in\s*stock|available\s*hai|avail\w*|kitne\s*ka|kitnay\s*ka|rate\s*kya)\b|دکھاؤ|دکھائیں|چاہیے|قیمت/i;

const GENERAL_QUESTION_RX =
  /(?:^|\b)(?:what\s+is|what\s+are|who\s+is|define|explain|meaning\s+of|difference\s+between|how\s+to\s+(?:wash|clean|iron|care|use|make|store|maintain)|vs\.?|kia\s+h(?:ai|ota|oti|ain)?|kya\s+h(?:ai|ota|oti|ain)?|kis\s+ko\s+kehte|farq\s+kya|matlab\s+kya|kya\s+farq|kia\s+farq|kaise\s+(?:dhoye|dho|wash|iron|saaf))(?:\b|$)|کیا\s*ہے|کیا\s*ہوتا|فرق\s*کیا/i;

const SIZE_CHART_STOPWORDS = new Set([
  'size', 'siz', 'chart', 'char', 'chrt', 'cahrt', 'crt', 'guide', 'guid', 'gid', 'sizing',
  'measurement', 'measurements', 'measurment', 'naap', 'nap', 'ka', 'ki', 'ke',
  'for', 'of', 'the', 'a', 'an', 'show', 'me', 'please', 'pls', 'plz', 'dikhao', 'dikha', 'bhejo',
  'batao', 'chahiye', 'chahye', 'give', 'send', 'what', 'is', 'my', 'your', 'in', 'this', 'that',
  'kya', 'kia', 'konsa', 'kaunsa', 'ayega', 'aayega', 'fit', 'hoga', 'saal', 'year', 'years', 'month', 'months',
  'do', 'de', 'den', 'dein', 'kar', 'kr', 'kro', 'karo', 'wala', 'wali', 'wale', 'iska', 'iski', 'us', 'uska', 'uski', 'iska',
]);

/**
 * Collapses accidental repeated letters (e.g. "litttle" -> "litle") for universal typo tolerance.
 */
export function normalizeRepeatedChars(token: string): string {
  return (token || '').toLowerCase().replace(/(.)\1{2,}/g, '$1$1').replace(/(.)\1+/g, '$1');
}

/** Standard bounded Levenshtein distance for universal spelling/typo tolerance. */
export function editDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

/**
 * Universal Fuzzy Token Score (zero hardcoded brand/product words):
 * Matches typos ("litttle" -> "little"), doubled chars, and truncated prefixes ("mist" -> "mister")
 * across ANY store type (garments, jewelry, electronics, grocery, etc.).
 */
export function scoreFuzzyProductMatch(hint: string, productName: string): number {
  const hintTokens = (hint || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !SIZE_CHART_STOPWORDS.has(t));
  if (hintTokens.length === 0 || !productName) return 0;

  const prodTokens = productName
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (prodTokens.length === 0) return 0;

  let totalScore = 0;
  let matchedCount = 0;

  for (const h of hintTokens) {
    const hNorm = normalizeRepeatedChars(h);
    let bestTok = 0;
    for (const p of prodTokens) {
      const pNorm = normalizeRepeatedChars(p);
      if (h === p || hNorm === pNorm) {
        bestTok = Math.max(bestTok, 10);
      } else if (p.startsWith(h) && h.length >= 3) {
        bestTok = Math.max(bestTok, 8);
      } else if (pNorm.startsWith(hNorm) && hNorm.length >= 3) {
        bestTok = Math.max(bestTok, 7);
      } else if (h.length >= 4 && p.length >= 4) {
        const dist = Math.min(editDistance(h, p), editDistance(hNorm, pNorm));
        const maxDist = Math.max(h.length, p.length) >= 6 ? 2 : 1;
        if (dist <= maxDist) {
          bestTok = Math.max(bestTok, 9 - dist * 2);
        }
      }
    }
    if (bestTok > 0) {
      matchedCount++;
      totalScore += bestTok;
    }
  }

  // Require at least half of meaningful hint tokens to match so random items never hijack the chart
  if (matchedCount === 0 || matchedCount < Math.ceil(hintTokens.length * 0.5)) return 0;
  return totalScore + (matchedCount === hintTokens.length ? 5 : 0);
}

export function extractSizeChartTopic(message: string): string | null {
  const cleaned = message
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  const tokens = cleaned
    .split(' ')
    .filter((t) => t.length >= 2 && !SIZE_CHART_STOPWORDS.has(t) && !/^\d+[ym]?$/.test(t));
  if (tokens.length === 0) return null;
  return tokens.slice(0, 3).join(' ');
}

export function classifyAssistantIntent(message: string): IntentClassification {
  const text = (message || '').trim();
  const intents: AssistantIntent[] = [];

  const isTracking = TRACKING_RX.test(text);
  const isSizeChart = SIZE_CHART_RX.test(text);
  const isPolicy = POLICY_RX.test(text);
  const isComplaint = COMPLAINT_RX.test(text);
  const isAccountCart = ACCOUNT_CART_RX.test(text);
  const hasShoppingVerb = SHOPPING_VERB_RX.test(text);
  const isGeneralQuestion =
    GENERAL_QUESTION_RX.test(text) &&
    !isPolicy &&
    !isTracking &&
    !isSizeChart &&
    !isComplaint &&
    !isAccountCart &&
    !hasShoppingVerb &&
    !/\b(price|rate|cost|rs\.?|pkr|stock|available|order|deliver|shipping|dc|size|color|colour|years?|saal|months?)\b/i.test(text);

  if (isComplaint) intents.push('complaint');
  if (isTracking) intents.push('order_tracking');
  if (isPolicy) intents.push('policy_info');
  if (isSizeChart) intents.push('size_chart');
  if (isAccountCart) intents.push('account_cart');
  if (isGeneralQuestion) intents.push('general_question');

  // Determine whether this is a pure non-shopping intent (NEVER show product cards)
  const isPureNonShopping =
    (isComplaint || isTracking || isPolicy || isSizeChart || isAccountCart || isGeneralQuestion) &&
    !(
      // Explicit dual intent: e.g. "return policy batao aur black jeans bhi dikhao"
      (/\b(aur|and|also|bhi)\b/i.test(text) && hasShoppingVerb && !isComplaint)
    );

  if (!isPureNonShopping) {
    // Check if it's a greeting-only message
    const isGreetingOnly =
      /^(hi|hello|hey|aoa|assalam[\s-]*o?[\s-]*alaikum|salam|salaam|good\s*(?:morning|afternoon|evening)|thanks|thank\s*you|shukriya|ok|okay|ji|yes|no|bye)[!.,\s]*$/i.test(
        text
      );
    if (!isGreetingOnly && text.length >= 2) {
      intents.push('shopping');
    } else if (intents.length === 0) {
      intents.push('other');
    }
  }

  if (intents.length === 0) intents.push('other');

  const primary: AssistantIntent = intents[0];
  const allowProductCards =
    intents.includes('shopping') &&
    !isComplaint &&
    primary !== 'policy_info' &&
    primary !== 'order_tracking' &&
    primary !== 'size_chart' &&
    primary !== 'general_question';

  return {
    primary,
    intents,
    allowProductCards,
    sizeChartTopic: isSizeChart ? extractSizeChartTopic(text) : null,
  };
}

/**
 * Checks if a candidate size chart actually matches the customer's requested topic.
 * Prevents returning an unrelated chart (e.g., Tracksuit chart for "Jeans ka size chart").
 */
export function doesSizeChartMatchTopic(chartName: string, topic: string | null): boolean {
  if (!topic) return true;
  const normChart = chartName.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const topicWords = topic
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);
  if (topicWords.length === 0) return true;
  return topicWords.some((w) => {
    const stem = w.endsWith('s') && w.length > 4 ? w.slice(0, -1) : w;
    return normChart.includes(w) || normChart.includes(stem);
  });
}

/**
 * Masks sensitive customer PII (phone numbers, order IDs, emails) before storing
 * queries in analytics / self-training logs.
 */
export function maskAssistantPII(text: string): string {
  if (!text) return '';
  return text
    // Email addresses
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[EMAIL]')
    // Order numbers like TV-6824, JZ-1042, ORD-9921, #6824
    .replace(/\b[A-Z]{2,5}-\d{3,8}\b/gi, '[ORDER]')
    .replace(/#\d{4,10}\b/g, '[ORDER]')
    // Phone numbers (Pakistani 03xx / +923xx or generic 10-14 digit numbers)
    .replace(/(?:\+?\d{1,3}[\s-]?)?(?:0?3\d{2}[\s-]?\d{7}|\d{10,14})\b/g, '[PHONE]')
    .trim();
}

export interface DiffItem {
  kind: 'instruction' | 'qa' | 'synonym' | 'test_case';
  title: string;
  input_text: string;
  output_text: string;
  active: boolean;
}

export interface BrainImportDiff {
  added: DiffItem[];
  changed: Array<{ before: DiffItem; after: DiffItem }>;
  removed: DiffItem[];
  duplicates: DiffItem[];
  conflicts: Array<{ existing: DiffItem; incoming: DiffItem; reason: string }>;
}

/**
 * Computes an exact preview diff before importing a Brain JSON file (Replace or Merge).
 */
export function computeBrainImportDiff(
  existingItems: DiffItem[],
  incomingItems: DiffItem[],
  mode: 'replace' | 'merge' | 'append'
): BrainImportDiff {
  const keyOf = (item: DiffItem) =>
    `${item.kind}::${item.input_text.trim().toLowerCase()}`;

  const existingMap = new Map<string, DiffItem>();
  for (const item of existingItems) {
    existingMap.set(keyOf(item), item);
  }

  const seenIncoming = new Set<string>();
  const added: DiffItem[] = [];
  const changed: Array<{ before: DiffItem; after: DiffItem }> = [];
  const duplicates: DiffItem[] = [];
  const conflicts: Array<{ existing: DiffItem; incoming: DiffItem; reason: string }> = [];

  for (const inc of incomingItems) {
    const k = keyOf(inc);
    if (seenIncoming.has(k)) {
      duplicates.push(inc);
      continue;
    }
    seenIncoming.add(k);

    const prev = existingMap.get(k);
    if (!prev) {
      added.push(inc);
    } else if (
      prev.output_text.trim() === inc.output_text.trim() &&
      prev.title.trim() === inc.title.trim()
    ) {
      duplicates.push(inc);
    } else {
      if (mode === 'append') {
        conflicts.push({
          existing: prev,
          incoming: inc,
          reason: 'Same trigger exists with a different answer/output (skipped in Append mode)',
        });
      } else {
        changed.push({ before: prev, after: inc });
        if (inc.kind === 'qa' || inc.kind === 'synonym') {
          conflicts.push({
            existing: prev,
            incoming: inc,
            reason: `Output changes from "${prev.output_text.slice(0, 40)}" to "${inc.output_text.slice(0, 40)}"`,
          });
        }
      }
    }
  }

  const removed: DiffItem[] =
    mode === 'replace'
      ? existingItems.filter((ex) => !seenIncoming.has(keyOf(ex)))
      : [];

  return { added, changed, removed, duplicates, conflicts };
}

const SUBJECT_STOPWORDS = new Set([
  'available', 'avail', 'hai', 'hain', 'he', 'h', 'ho', 'hoga', 'milega', 'milenge', 'milta', 'milti',
  'kia', 'kya', 'show', 'dikhao', 'dikha', 'dikhaiye', 'batao', 'please', 'pls', 'plz', 'for', 'me', 'my',
  'all', 'any', 'some', 'the', 'and', 'aur', 'or', 'ya', 'in', 'of', 'to', 'a', 'an', 'with', 'only', 'sirf',
  'chahiye', 'chahye', 'want', 'need', 'looking', 'search', 'serch', 'find', 'buy', 'best', 'seller', 'sellers',
  'new', 'arrival', 'arrivals', 'sale', 'discount', 'under', 'around', 'below', 'above', 'price', 'rate',
  'stock', 'items', 'item', 'article', 'articles', 'product', 'products', 'collection', 'collections', 'more',
  'dono', 'both', 'color', 'colour', 'colors', 'size', 'sizes', 'year', 'years', 'saal', 'month', 'months',
  'boys', 'boy', 'girls', 'girl', 'kids', 'kid', 'men', 'women', 'unisex', 'baby', 'beta', 'beti', 'larka', 'larki',
  'red', 'blue', 'green', 'black', 'white', 'pink', 'yellow', 'brown', 'navy', 'grey', 'gray', 'purple', 'orange', 'maroon', 'beige', 'khaki',
  'winter', 'summer', 'warm', 'cool', 'soft',
  'galat', 'aaya', 'aya', 'gaya', 'karoon', 'karun', 'karon', 'karen', 'karna', 'karwana', 'kese', 'kaise', 'keun', 'krn', 'kru', 'krun', 'krna', 'kro', 'kren', 'kar', 'de', 'do', 'den', 'lo', 'le', 'len',
  'chota', 'bara', 'bada', 'nahi', 'nahin', 'problem', 'issue', 'masla', 'help', 'madad', 'mera', 'meri', 'mere', 'change', 'return', 'retern', 'retarn', 'exchange', 'exchenge', 'wapis', 'wapsi', 'tabdeel', 'badal', 'badalna',
]);

/**
 * Universal False-Fuzzy Guard:
 * Prevents loose trigram matches (e.g. "shoes" matching "shorts", or "burger"/"masala" dumping random store items).
 * Works across ANY store type without hardcoding categories or products.
 */
export function filterFalseFuzzyProducts<
  T extends { name: string; category_name?: string | null; slug?: string | null }
>(
  normalizedQuery: string,
  products: T[]
): { matched: T[]; missingSubject: string | null } {
  const tokens = (normalizedQuery || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !SUBJECT_STOPWORDS.has(t) && !/^\d+(?:-\d+)?[ym]?$/.test(t));

  if (tokens.length === 0 || products.length === 0) {
    return { matched: products, missingSubject: null };
  }

  const wordMatches = (hay: string, tok: string): boolean => {
    const stem = tok.endsWith('es') && tok.length > 4
      ? tok.slice(0, -2)
      : tok.endsWith('s') && tok.length > 3
      ? tok.slice(0, -1)
      : tok;
    const escTok = tok.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const escStem = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return (
      new RegExp(`\\b${escTok}\\b`, 'i').test(hay) ||
      new RegExp(`\\b${escStem}s?\\b`, 'i').test(hay)
    );
  };

  const strictMatched = products.filter((p) => {
    const hay = `${p.name} ${p.category_name || ''} ${(p.slug || '').replace(/-/g, ' ')}`.toLowerCase();
    return tokens.some((tok) => wordMatches(hay, tok));
  });

  if (strictMatched.length === 0) {
    return { matched: [], missingSubject: tokens.join(' ') };
  }
  return { matched: strictMatched, missingSubject: null };
}
