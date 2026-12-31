/**
 * Optional, Ultra-Fast General-Knowledge Web Search Helper (Default OFF per store).
 * Security & Speed Guarantees:
 * - ONLY runs when store admin explicitly enables `allow_web_search: true`.
 * - NEVER called for store prices, stock, orders, discounts, or store policies.
 * - Queries Wikipedia REST Summary API + DuckDuckGo Instant Answer in parallel (3s timeout, 10m RAM cache).
 * - Cleans Roman Urdu / Urdu / English filler words ("cotton kia h" -> "cotton") for real hits.
 * - All web text is treated as untrusted data and sanitized against prompt-injection directives.
 */

const _webCache = new Map<
  string,
  { snippet: string; sourceUrl: string; sourceTitle: string; expiresAt: number }
>();

const INJECTION_CLEAN_RX =
  /(?:ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?)|system\s*prompt|reveal\s+api\s*key)/gi;

const STORE_FACT_BLOCK_RX =
  /\b(price|rs\.?|pkr|stock|available|order|track|return|refund|exchange|delivery|shipping|dc|discount|coupon|cod)\b/i;

const QUERY_FILLER_RX =
  /\b(what\s+is|what\s+are|who\s+is|define|explain|meaning\s+of|tell\s+me\s+about|difference\s+between|how\s+to|kia\s+h(?:ai|ota|oti|ain)?|kya\s+h(?:ai|ota|oti|ain)?|kis\s+ko\s+kehte|farq\s+kya|matlab\s+kya|kya\s+farq|kia\s+farq|mein|me|ka|ki|ke|aur|batao|bata\s*do|please|pls|the|a|an)\b/gi;

export function extractCleanWebTopic(rawQuery: string): string {
  const cleaned = (rawQuery || '')
    .replace(QUERY_FILLER_RX, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || (rawQuery || '').trim();
}

export function shouldUseOptionalWebSearch(
  query: string,
  intent: string,
  hasProducts: boolean
): boolean {
  const q = (query || '').trim();
  if (q.length < 4 || q.length > 220) return false;
  if (intent === 'general_question') return true;
  if (
    intent === 'order_tracking' ||
    intent === 'policy_info' ||
    intent === 'complaint' ||
    intent === 'account_cart' ||
    intent === 'size_chart'
  ) {
    return false;
  }
  if (hasProducts || STORE_FACT_BLOCK_RX.test(q)) return false;
  return /\b(what\s+is|difference\s+between|how\s+to|vs\.?|farq|kia\s+h|kya\s+h|care\s+guide|wash|iron|compare)\b/i.test(
    q
  );
}

async function fetchWikipediaSummary(
  topic: string,
  signal: AbortSignal
): Promise<{ snippet: string; sourceUrl: string; sourceTitle: string } | null> {
  try {
    const slug = encodeURIComponent(topic.replace(/\s+/g, '_'));
    const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${slug}`, {
      signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'UniversalShopAssistant/1.0',
      },
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      title?: string;
      extract?: string;
      content_urls?: { desktop?: { page?: string } };
      type?: string;
    };
    if (data.type === 'disambiguation' || !data.extract) return null;
    return {
      snippet: data.extract.replace(INJECTION_CLEAN_RX, '').trim().slice(0, 520),
      sourceUrl: String(data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${slug}`),
      sourceTitle: String(data.title || topic),
    };
  } catch {
    return null;
  }
}

async function fetchDuckDuckGoSummary(
  topic: string,
  signal: AbortSignal
): Promise<{ snippet: string; sourceUrl: string; sourceTitle: string } | null> {
  try {
    const res = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(topic)}&format=json&no_html=1&skip_disambig=1`,
      { signal, headers: { Accept: 'application/json' }, cache: 'no-store' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      Heading?: string;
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
    return {
      snippet: rawSnippet.replace(INJECTION_CLEAN_RX, '').trim().slice(0, 520),
      sourceUrl: String(data.AbstractURL || data.RelatedTopics?.[0]?.FirstURL || ''),
      sourceTitle: String(data.Heading || topic),
    };
  } catch {
    return null;
  }
}

async function fetchConfiguredSearchProvider(
  query: string,
  signal: AbortSignal
): Promise<{ snippet: string; sourceUrl: string; sourceTitle: string } | null> {
  // Optional server-side Serper.dev (SERPER_API_KEY) or Tavily (TAVILY_API_KEY) when configured
  const serperKey = process.env.SERPER_API_KEY;
  if (serperKey) {
    try {
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        signal,
        headers: { 'X-API-KEY': serperKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q: query, num: 3 }),
        cache: 'no-store',
      });
      if (res.ok) {
        const d = (await res.json()) as {
          answerBox?: { answer?: string; snippet?: string; title?: string; link?: string };
          organic?: Array<{ title?: string; snippet?: string; link?: string }>;
        };
        const snippet = (d.answerBox?.answer || d.answerBox?.snippet || d.organic?.[0]?.snippet || '').trim();
        if (snippet) {
          return {
            snippet: snippet.replace(INJECTION_CLEAN_RX, '').slice(0, 520),
            sourceUrl: String(d.answerBox?.link || d.organic?.[0]?.link || ''),
            sourceTitle: String(d.answerBox?.title || d.organic?.[0]?.title || 'Web Search'),
          };
        }
      }
    } catch {}
  }

  const tavilyKey = process.env.TAVILY_API_KEY;
  if (tavilyKey) {
    try {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ api_key: tavilyKey, query, max_results: 2, include_answer: true }),
        cache: 'no-store',
      });
      if (res.ok) {
        const d = (await res.json()) as {
          answer?: string;
          results?: Array<{ title?: string; content?: string; url?: string }>;
        };
        const snippet = (d.answer || d.results?.[0]?.content || '').trim();
        if (snippet) {
          return {
            snippet: snippet.replace(INJECTION_CLEAN_RX, '').slice(0, 520),
            sourceUrl: String(d.results?.[0]?.url || ''),
            sourceTitle: String(d.results?.[0]?.title || 'Web Search'),
          };
        }
      }
    } catch {}
  }

  return null;
}

export async function fetchFastGeneralWebContext(
  query: string
): Promise<{ snippet: string; sourceUrl: string; sourceTitle: string } | null> {
  const topic = extractCleanWebTopic(query);
  const cacheKey = topic.toLowerCase();
  const cached = _webCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      snippet: cached.snippet,
      sourceUrl: cached.sourceUrl,
      sourceTitle: cached.sourceTitle,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const providerHit = await fetchConfiguredSearchProvider(query, controller.signal);
    if (providerHit) {
      _webCache.set(cacheKey, { ...providerHit, expiresAt: Date.now() + 10 * 60_000 });
      return providerHit;
    }

    const [wikiRes, ddgRes] = await Promise.all([
      fetchWikipediaSummary(topic, controller.signal),
      fetchDuckDuckGoSummary(topic, controller.signal),
    ]);

    const best = wikiRes || ddgRes;
    if (!best) return null;

    if (_webCache.size >= 150) {
      const oldest = _webCache.keys().next().value;
      if (oldest) _webCache.delete(oldest);
    }
    _webCache.set(cacheKey, {
      ...best,
      expiresAt: Date.now() + 10 * 60_000,
    });
    return best;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
