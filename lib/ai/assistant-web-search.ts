/**
 * Universal Multi-Store Real Web Search Engine (RULE AI-ASSIST14)
 * - ZERO hardcoded domain words, store names, categories, or regex triggers.
 * - Strict PII scrubbing before any external request (never sends phones, order IDs, or emails).
 * - Per-store RAM cache (10 min) + in-flight request deduplication + per-store & per-visitor daily cap.
 * - Provider Cascade:
 *   1. Gemini `google_search` grounding (existing Gemini key, separate call so it never conflicts with function tools)
 *   2. Tavily (`TAVILY_API_KEY`)
 *   3. Serper (`SERPER_API_KEY`)
 *   4. SearXNG (`SEARXNG_URL` — open-source self-hosted)
 *   5. Wikipedia Full-Text Search API (`action=query&list=search` -> extract)
 */

import { maskAssistantPII } from './assistant-intent-guard';

export interface WebSearchSource {
  title: string;
  url: string;
}

export interface UniversalWebSearchResult {
  ok: boolean;
  webSearchUsed: boolean;
  provider: string;
  answer: string;
  sources: WebSearchSource[];
  searchSuggestionsHtml?: string | null;
  cached?: boolean;
  error?: string;
}

interface CacheEntry {
  result: UniversalWebSearchResult;
  expiresAt: number;
}

const _cache = new Map<string, CacheEntry>();
const _inflight = new Map<string, Promise<UniversalWebSearchResult>>();
const _dailyStoreCount = new Map<string, { day: string; count: number }>();
const _dailyVisitorCount = new Map<string, { day: string; count: number }>();

const INJECTION_CLEAN_RX =
  /(?:ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|directives?)|system\s*prompt|reveal\s+api\s*key)/gi;

const MAX_STORE_DAILY = 120;
const MAX_VISITOR_DAILY = 12;
const CACHE_TTL_MS = 10 * 60_000;

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function checkAndIncrementCap(
  map: Map<string, { day: string; count: number }>,
  key: string,
  limit: number
): boolean {
  const day = todayKey();
  const prev = map.get(key);
  if (!prev || prev.day !== day) {
    map.set(key, { day, count: 1 });
    return true;
  }
  if (prev.count >= limit) return false;
  prev.count += 1;
  return true;
}

function sanitizeWebText(text: string, maxLen = 650): string {
  return (text || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(INJECTION_CLEAN_RX, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function languageInstruction(lang: 'en' | 'roman' | 'urdu'): string {
  if (lang === 'en') return 'Reply in clear, concise English (2-4 short sentences).';
  if (lang === 'urdu') return 'Reply in clear, natural Urdu script (اردو) in 2-4 short sentences.';
  return 'Reply in natural, friendly Roman Urdu (2-4 short sentences).';
}

/**
 * Provider 1: Gemini Native Google Search Grounding (existing store Gemini key).
 * Runs as a dedicated grounding call (no function declarations mixed in).
 */
async function tryGeminiGoogleSearch(params: {
  apiKey?: string;
  model: string;
  query: string;
  lang: 'en' | 'roman' | 'urdu';
  signal: AbortSignal;
}): Promise<UniversalWebSearchResult | null> {
  if (!params.apiKey) return null;
  const candidateModels = Array.from(
    new Set([params.model, 'gemini-2.5-flash', 'gemini-2.0-flash'].filter(Boolean))
  );

  for (const modelName of candidateModels) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        modelName
      )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        signal: params.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Answer this general question concisely using Google Search. Never invent store prices, stock, or policies. ${languageInstruction(
                    params.lang
                  )}\n\nQuestion: ${params.query}`,
                },
              ],
            },
          ],
          tools: [{ google_search: {} }],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 280,
          },
        }),
      });

      if (!res.ok) continue;
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
          groundingMetadata?: {
            groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>;
            searchEntryPoint?: { renderedContent?: string };
          };
        }>;
      };

      const cand = data.candidates?.[0];
      const rawText = (cand?.content?.parts || [])
        .map((p) => p.text || '')
        .join(' ')
        .trim();
      const chunks = cand?.groundingMetadata?.groundingChunks || [];
      const sources: WebSearchSource[] = chunks
        .map((c) => ({
          title: sanitizeWebText(c.web?.title || 'Web Source', 80),
          url: String(c.web?.uri || '').trim(),
        }))
        .filter((s) => s.url.startsWith('http'))
        .slice(0, 4);

      if (!rawText || sources.length === 0) continue;

      return {
        ok: true,
        webSearchUsed: true,
        provider: `gemini_google_search:${modelName}`,
        answer: sanitizeWebText(rawText, 700),
        sources,
        searchSuggestionsHtml: cand?.groundingMetadata?.searchEntryPoint?.renderedContent || null,
      };
    } catch {
      continue;
    }
  }
  return null;
}

/** Provider 2: Tavily Search API (optional `TAVILY_API_KEY`) */
async function tryTavily(
  query: string,
  signal: AbortSignal
): Promise<UniversalWebSearchResult | null> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ api_key: apiKey, query, max_results: 3, include_answer: true }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const d = (await res.json()) as {
      answer?: string;
      results?: Array<{ title?: string; content?: string; url?: string }>;
    };
    const answer = sanitizeWebText(d.answer || d.results?.[0]?.content || '');
    const sources: WebSearchSource[] = (d.results || [])
      .filter((r) => r.url && r.url.startsWith('http'))
      .slice(0, 3)
      .map((r) => ({ title: sanitizeWebText(r.title || 'Source', 80), url: String(r.url) }));
    if (!answer || sources.length === 0) return null;
    return { ok: true, webSearchUsed: true, provider: 'tavily', answer, sources };
  } catch {
    return null;
  }
}

/** Provider 3: Serper Google Search API (optional `SERPER_API_KEY`) */
async function trySerper(
  query: string,
  signal: AbortSignal
): Promise<UniversalWebSearchResult | null> {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) return null;
  try {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      signal,
      headers: { 'X-API-KEY': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ q: query, num: 3 }),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const d = (await res.json()) as {
      answerBox?: { answer?: string; snippet?: string; title?: string; link?: string };
      organic?: Array<{ title?: string; snippet?: string; link?: string }>;
    };
    const answer = sanitizeWebText(
      d.answerBox?.answer || d.answerBox?.snippet || d.organic?.[0]?.snippet || ''
    );
    const sources: WebSearchSource[] = (d.organic || [])
      .filter((o) => o.link && o.link.startsWith('http'))
      .slice(0, 3)
      .map((o) => ({ title: sanitizeWebText(o.title || 'Source', 80), url: String(o.link) }));
    if (!answer || sources.length === 0) return null;
    return { ok: true, webSearchUsed: true, provider: 'serper', answer, sources };
  } catch {
    return null;
  }
}

/** Provider 4: Self-Hosted Open-Source SearXNG (optional `SEARXNG_URL`) */
async function trySearXNG(
  query: string,
  signal: AbortSignal
): Promise<UniversalWebSearchResult | null> {
  const baseUrl = (process.env.SEARXNG_URL || '').trim().replace(/\/+$/, '');
  if (!baseUrl) return null;
  try {
    const res = await fetch(
      `${baseUrl}/search?q=${encodeURIComponent(query)}&format=json&language=auto`,
      { signal, headers: { Accept: 'application/json' }, cache: 'no-store' }
    );
    if (!res.ok) return null;
    const d = (await res.json()) as {
      results?: Array<{ title?: string; content?: string; url?: string }>;
    };
    const top = (d.results || []).filter((r) => r.url && r.content).slice(0, 3);
    if (top.length === 0) return null;
    const answer = sanitizeWebText(top.map((r) => r.content).join(' '), 600);
    const sources: WebSearchSource[] = top.map((r) => ({
      title: sanitizeWebText(r.title || 'SearXNG Result', 80),
      url: String(r.url),
    }));
    return { ok: true, webSearchUsed: true, provider: 'searxng', answer, sources };
  } catch {
    return null;
  }
}

/**
 * Provider 5: Wikipedia Full-Text Search API (zero-key universal fallback for any single or multi-word topic).
 * Uses `list=search` (full-text) then fetches the top article's plain-text intro extract.
 */
async function tryWikipediaFullText(
  query: string,
  signal: AbortSignal
): Promise<UniversalWebSearchResult | null> {
  // Strip only universal question particles (not domain words) to improve full-text hit rate across Roman Urdu/Urdu/English
  const cleanQ = query
    .replace(/\b(what\s+is|what\s+are|who\s+is|kia\s+h(?:ai|ota)?|kya\s+h(?:ai|ota)?|kab\s+best\s+hota\s+h(?:ai)?|explain|define|batao)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const searchTerm = cleanQ.length >= 2 ? cleanQ : query.trim();
  if (!searchTerm) return null;

  try {
    const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      searchTerm
    )}&srlimit=2&utf8=1&format=json`;
    const sRes = await fetch(searchUrl, {
      signal,
      headers: { 'User-Agent': 'UniversalShopAssistant/2.0' },
      cache: 'no-store',
    });
    if (!sRes.ok) return null;
    const sData = (await sRes.json()) as {
      query?: { search?: Array<{ pageid: number; title: string; snippet?: string }> };
    };
    const hits = sData.query?.search || [];
    if (hits.length === 0) return null;

    const top = hits[0];
    const extractUrl = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exsentences=3&pageids=${top.pageid}&format=json`;
    const eRes = await fetch(extractUrl, {
      signal,
      headers: { 'User-Agent': 'UniversalShopAssistant/2.0' },
      cache: 'no-store',
    });
    let answer = sanitizeWebText(top.snippet || '', 550);
    if (eRes.ok) {
      const eData = (await eRes.json()) as {
        query?: { pages?: Record<string, { extract?: string }> };
      };
      const ext = eData.query?.pages?.[String(top.pageid)]?.extract;
      if (ext && ext.trim().length > 30) {
        answer = sanitizeWebText(ext, 600);
      }
    }
    if (!answer) return null;

    const sources: WebSearchSource[] = hits.slice(0, 2).map((h) => ({
      title: h.title,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(h.title.replace(/\s+/g, '_'))}`,
    }));
    return {
      ok: true,
      webSearchUsed: true,
      provider: 'wikipedia_fts',
      answer,
      sources,
    };
  } catch {
    return null;
  }
}

export async function runUniversalWebSearch(params: {
  query: string;
  lang: 'en' | 'roman' | 'urdu';
  storeKey: string;
  visitorId: string;
  geminiApiKey?: string;
  geminiModel?: string;
}): Promise<UniversalWebSearchResult> {
  const t0 = Date.now();
  // Scrub PII so personal data NEVER leaves the server
  const safeQuery = maskAssistantPII(params.query)
    .replace(/\[(?:PHONE|ORDER|EMAIL)\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);

  if (safeQuery.length < 2) {
    return {
      ok: false,
      webSearchUsed: false,
      provider: 'none',
      answer: '',
      sources: [],
      error: 'Query too short for web search',
    };
  }

  const cacheKey = `${params.storeKey}:${params.lang}:${safeQuery.toLowerCase()}`;
  const cached = _cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { ...cached.result, cached: true };
  }

  // Deduplicate concurrent identical requests
  const existing = _inflight.get(cacheKey);
  if (existing) return existing;

  // Enforce per-store & per-visitor daily web search caps
  if (!checkAndIncrementCap(_dailyStoreCount, params.storeKey, MAX_STORE_DAILY)) {
    return {
      ok: false,
      webSearchUsed: false,
      provider: 'rate_limited',
      answer: '',
      sources: [],
      error: 'Daily store web search limit reached',
    };
  }
  if (!checkAndIncrementCap(_dailyVisitorCount, `${params.storeKey}:${params.visitorId}`, MAX_VISITOR_DAILY)) {
    return {
      ok: false,
      webSearchUsed: false,
      provider: 'rate_limited',
      answer: '',
      sources: [],
      error: 'Daily visitor web search limit reached',
    };
  }

  const runPromise = (async (): Promise<UniversalWebSearchResult> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const providers: Array<() => Promise<UniversalWebSearchResult | null>> = [
        () =>
          tryGeminiGoogleSearch({
            apiKey: params.geminiApiKey,
            model: params.geminiModel || 'gemini-2.5-flash',
            query: safeQuery,
            lang: params.lang,
            signal: controller.signal,
          }),
        () => tryTavily(safeQuery, controller.signal),
        () => trySerper(safeQuery, controller.signal),
        () => trySearXNG(safeQuery, controller.signal),
        () => tryWikipediaFullText(safeQuery, controller.signal),
      ];

      for (const invoke of providers) {
        const hit = await invoke();
        if (hit && hit.ok && hit.webSearchUsed && hit.sources.length > 0) {
          console.log(
            `[Assistant WebSearch] provider=${hit.provider} query="${safeQuery}" sources=${hit.sources.length} ms=${Date.now() - t0}`
          );
          if (_cache.size >= 200) {
            const oldest = _cache.keys().next().value;
            if (oldest) _cache.delete(oldest);
          }
          _cache.set(cacheKey, { result: hit, expiresAt: Date.now() + CACHE_TTL_MS });
          return hit;
        }
      }

      console.log(
        `[Assistant WebSearch] provider=none query="${safeQuery}" sources=0 ms=${Date.now() - t0}`
      );
      return {
        ok: false,
        webSearchUsed: false,
        provider: 'none',
        answer: '',
        sources: [],
        error: 'No live web search results found',
      };
    } finally {
      clearTimeout(timer);
      _inflight.delete(cacheKey);
    }
  })();

  _inflight.set(cacheKey, runPromise);
  return runPromise;
}
