/**
 * Optional, Ultra-Fast General-Knowledge Web Search Helper (Default OFF per store).
 * Security & Speed Guarantees:
 * - ONLY runs when store admin explicitly enables `allow_web_search: true`.
 * - NEVER called for store prices, stock, orders, discounts, or store policies.
 * - 10-minute RAM cache (0ms on repeat queries) + strict 2.5s timeout so chat never slows down.
 * - All web text is treated as untrusted data and sanitized against prompt-injection directives.
 */

const _webCache = new Map<string, { snippet: string; sourceUrl: string; expiresAt: number }>();

const INJECTION_CLEAN_RX =
  /(?:ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?)|system\s*prompt|reveal\s+api\s*key)/gi;

const STORE_FACT_BLOCK_RX =
  /\b(price|rs\.?|pkr|stock|available|order|track|return|refund|exchange|delivery|shipping|dc|discount|coupon|cod)\b/i;

export function shouldUseOptionalWebSearch(
  query: string,
  intent: string,
  hasProducts: boolean
): boolean {
  const q = (query || '').trim();
  if (q.length < 12 || q.length > 200) return false;
  if (intent === 'order_tracking' || intent === 'policy_info' || intent === 'complaint' || intent === 'account_cart') {
    return false;
  }
  if (hasProducts || STORE_FACT_BLOCK_RX.test(q)) return false;
  return /\b(what\s+is|difference\s+between|how\s+to|vs\.?|farq|kya\s+hota|kaise\s+wash|care\s+guide|material|fabric|wash|iron|compare)\b/i.test(
    q
  );
}

export async function fetchFastGeneralWebContext(
  query: string
): Promise<{ snippet: string; sourceUrl: string } | null> {
  const norm = query.toLowerCase().replace(/\s+/g, ' ').trim();
  const cached = _webCache.get(norm);
  if (cached && cached.expiresAt > Date.now()) {
    return { snippet: cached.snippet, sourceUrl: cached.sourceUrl };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(norm)}&format=json&no_html=1&skip_disambig=1`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      AbstractText?: string;
      AbstractURL?: string;
      Answer?: string;
      RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
    };

    const rawSnippet =
      (data.AbstractText || '').trim() ||
      (data.Answer || '').trim() ||
      (Array.isArray(data.RelatedTopics)
        ? data.RelatedTopics.map((t) => (t?.Text || '').trim())
            .filter(Boolean)
            .slice(0, 2)
            .join(' | ')
        : '');

    if (!rawSnippet) return null;
    const safeSnippet = rawSnippet.replace(INJECTION_CLEAN_RX, '').slice(0, 450);
    const sourceUrl = String(data.AbstractURL || data.RelatedTopics?.[0]?.FirstURL || '').slice(0, 200);

    if (_webCache.size >= 150) {
      const oldest = _webCache.keys().next().value;
      if (oldest) _webCache.delete(oldest);
    }
    _webCache.set(norm, {
      snippet: safeSnippet,
      sourceUrl,
      expiresAt: Date.now() + 10 * 60_000,
    });
    return { snippet: safeSnippet, sourceUrl };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
