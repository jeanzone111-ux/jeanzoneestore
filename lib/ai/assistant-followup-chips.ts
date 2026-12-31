/**
 * Universal Context-Relevant Follow-Up Chips Engine (RULE AI-ASSIST14)
 * - ZERO hardcoded categories, products, or domain words.
 * - Replaces blind `categories.slice(0, 3)` with strict relevance scoring against
 *   the customer's current question, the assistant's answer, and THIS store's real in-stock
 *   categories & product names.
 * - If nothing in the store is relevant to the topic, returns [] (never suggests unrelated items!).
 */

const CHIP_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'what', 'when', 'where', 'which',
  'how', 'why', 'are', 'was', 'were', 'best', 'good', 'better', 'very', 'more', 'most',
  'about', 'into', 'your', 'have', 'does', 'can', 'will', 'should', 'would', 'could',
  'kya', 'kia', 'kab', 'kahan', 'kaise', 'kese', 'hota', 'hoti', 'hote', 'hai', 'hain',
  'mein', 'aur', 'par', 'liye', 'wala', 'wali', 'wale', 'batao', 'dikhao', 'please',
  'store', 'shop', 'items', 'item', 'product', 'products', 'show', 'buy', 'need', 'want',
]);

function tokenizeMeaningful(text: string): string[] {
  return Array.from(
    new Set(
      (text || '')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 3 && !CHIP_STOPWORDS.has(t))
    )
  );
}

function stemWord(w: string): string {
  if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith('es') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('s') && w.length > 3) return w.slice(0, -1);
  return w;
}

export function buildRelevantFollowUpChips(params: {
  question: string;
  answer: string;
  storeCategories: string[];
  storeSeasons?: string[];
  storeProductNames?: string[];
  activeAudience?: string;
  maxChips?: number;
}): string[] {
  const maxChips = params.maxChips ?? 4;
  const contextTokens = tokenizeMeaningful(`${params.question} ${params.answer}`);
  if (contextTokens.length === 0) return [];

  const contextStems = new Set(contextTokens.map(stemWord));
  const aud = (params.activeAudience || '').toLowerCase();

  const scored: Array<{ label: string; score: number }> = [];
  const seen = new Set<string>();

  const scoreCandidate = (label: string, extraText = ''): number => {
    const clean = label.trim();
    if (!clean || clean.length < 2) return 0;
    const cl = clean.toLowerCase();

    // Respect active gender filter strictly
    if (aud === 'girls' && /\b(boys?|men)\b/.test(cl)) return 0;
    if (aud === 'boys' && /\b(girls?|frock|women)\b/.test(cl)) return 0;

    const candTokens = tokenizeMeaningful(`${clean} ${extraText}`);
    let score = 0;
    for (const ct of candTokens) {
      const cs = stemWord(ct);
      if (contextTokens.includes(ct)) score += 10;
      else if (contextStems.has(cs)) score += 7;
    }
    return score;
  };

  // 1. Score real store categories
  for (const cat of params.storeCategories || []) {
    const sc = scoreCandidate(cat);
    if (sc > 0 && !seen.has(cat.toLowerCase())) {
      seen.add(cat.toLowerCase());
      scored.push({ label: cat, score: sc + 2 });
    }
  }

  // 2. Score real store seasons (if store has seasonal catalog)
  for (const season of params.storeSeasons || []) {
    const sc = scoreCandidate(season);
    if (sc > 0 && !seen.has(season.toLowerCase())) {
      seen.add(season.toLowerCase());
      scored.push({ label: season, score: sc + 1 });
    }
  }

  // 3. Score matching tokens that exist in this store's real in-stock product titles (guarantees tap returns results!)
  if (Array.isArray(params.storeProductNames) && params.storeProductNames.length > 0) {
    const qTokens = tokenizeMeaningful(params.question);
    for (const tok of qTokens) {
      if (tok.length < 4 || seen.has(tok)) continue;
      const st = stemWord(tok);
      const matchCount = params.storeProductNames.filter((pn) => {
        const pnl = pn.toLowerCase();
        return pnl.includes(tok) || pnl.includes(st);
      }).length;
      if (matchCount > 0) {
        const pretty = tok.charAt(0).toUpperCase() + tok.slice(1);
        const label = aud ? `${aud.charAt(0).toUpperCase() + aud.slice(1)} ${pretty}` : `${pretty} items`;
        if (!seen.has(label.toLowerCase())) {
          seen.add(label.toLowerCase());
          scored.push({ label, score: 9 + Math.min(matchCount, 5) });
        }
      }
    }
  }

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxChips)
    .map((x) => x.label);
}
