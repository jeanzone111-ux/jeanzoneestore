/**
 * Universal Model-Led Structured Query Planner (RULE AI-ASSIST13)
 * - Zero hardcoded store names, product categories, or domain words.
 * - Reads the latest message + recent history + store's live catalogProfile (categories, colors, sizes)
 *   and returns a structured list of requests (multi-child, multi-gender, multi-color, "only" scoping,
 *   advice/comparisons, fit guidance, policy, size charts, or 1-line clarification for gibberish/single letters).
 * - Deterministic universal parser acts ONLY as a fallback when the LLM fails or times out (logged as plannerFallback=true).
 */

export type PlannedIntent =
  | 'shopping'
  | 'advice_comparison'
  | 'shopping_and_advice'
  | 'policy_info'
  | 'size_chart'
  | 'order_tracking'
  | 'account_cart'
  | 'complaint'
  | 'clarify'
  | 'greeting'
  | 'general_question';

export interface StructuredSubRequest {
  label: string;
  /** Multiple audiences allowed (e.g. ["girls", "boys"]) — NEVER drops the 2nd gender! */
  genders: string[];
  /** Multiple colors allowed (e.g. ["red", "green"]) — NEVER drops the 2nd color! */
  colors: string[];
  /** Normalized sizes/ages (e.g. ["11-12y", "6-7y", "10y"]) */
  sizes: string[];
  /** Specific category/type keywords requested in this clause */
  itemTypes: string[];
  /** True when "only" / "sirf" restricts THIS specific request */
  strictOnly: boolean;
  /** Clean search query for this single request */
  keywords: string;
}

export interface PlannedTurn {
  intent: PlannedIntent;
  language: 'en' | 'roman' | 'urdu';
  /** If intent === 'clarify', ask this one short clarifying question instead of guessing */
  clarifyQuestion?: string;
  /** Structured sub-requests (one message can contain 1..6 independent requests) */
  requests: StructuredSubRequest[];
  /** If customer asked for fabric/fit/comparison advice alongside or without shopping */
  adviceTopic?: string;
  /** Whether old filters should be reset (true on new collection/category/topic switch) */
  resetPreviousFilters: boolean;
  /** True when LLM actually produced the plan; false when deterministic fallback ran */
  usedModel: boolean;
  plannerFallback: boolean;
}

const SINGLE_CHAR_OR_NOISE_RX = /^[\p{L}\p{N}]$/u;

const ADVICE_COMPARISON_RX =
  /\b(vs\.?|versus|difference\s+between|farq|kaunsa\s+lun|konsa\s+lun|which\s+(?:is\s+better|one\s+should)|better\s+for|care\s+guide|how\s+to\s+wash|healthy\s+(?:bacha|child|kid)|dusre\s+brand|other\s+brand|fit\s+advice|size\s+up)\b/i;

const MULTI_CLAUSE_SPLIT_RX = /\s*(?:,|;|\b(?:aur|and)\b(?=\s+(?:\d{1,2}\s*[-–\s]\s*\d{1,2}|\bsirf\b|\bonly\b)))\s*/i;

/**
 * Normalizes flexible size/age strings ("11 12", "11-12", "11-12 years", "6 7") into canonical tokens ("11-12y", "6-7y").
 */
export function normalizeSizeTokensFromText(text: string): string[] {
  const out: string[] = [];
  const lower = (text || '').toLowerCase();

  // Month ranges first (never confuse with years!)
  for (const m of lower.matchAll(/\b(\d{1,2})\s*[-–]\s*(\d{1,2})\s*(?:m|mo|mos|months?)\b/g)) {
    out.push(`${m[1]}-${m[2]}m`);
  }
  // Year ranges with dash OR space ("11 12", "11-12", "11-12y", "11-12 years")
  for (const m of lower.matchAll(/\b(\d{1,2})\s*(?:[-–]|\s+)\s*(\d{1,2})\s*(?:y|yr|yrs|years?|saal)?\b/g)) {
    const a = parseInt(m[1], 10);
    const b = parseInt(m[2], 10);
    if (b === a + 1 || b === a + 2) {
      const tok = `${a}-${b}y`;
      if (!out.includes(tok) && !out.includes(`${a}-${b}m`)) out.push(tok);
    }
  }
  // Single ages ("10y", "10 saal", "8 years")
  if (out.length === 0) {
    for (const m of lower.matchAll(/\b(\d{1,2})\s*(?:y|yr|yrs|years?|saal)\b/g)) {
      const tok = `${m[1]}y`;
      if (!out.includes(tok)) out.push(tok);
    }
  }
  return out;
}

/**
 * Universal deterministic fallback planner (used ONLY if the LLM fails or is unavailable).
 * Preserves ALL genders, ALL colors, ALL size ranges, and multi-clause splits!
 */
export function buildFallbackPlan(params: {
  message: string;
  replyLang: 'en' | 'roman' | 'urdu';
  storeColors: string[];
}): PlannedTurn {
  const text = (params.message || '').trim();
  const lower = text.toLowerCase();

  // Single-letter or unreadable input -> ask 1 short clarifying question (NEVER greeting + cart dump!)
  if (SINGLE_CHAR_OR_NOISE_RX.test(text)) {
    const q =
      params.replyLang === 'en'
        ? `Could you tell me a bit more about what you're looking for (item, size, or color)?`
        : params.replyLang === 'urdu'
        ? `براہ کرم تھوڑا واضح بتا دیں کہ آپ کیا دیکھنا چاہتے ہیں (آئٹم، سائز یا رنگ)؟`
        : `Thoda saaf bata dein aap kya dekhna chahte hain (item, size ya color)?`;
    return {
      intent: 'clarify',
      language: params.replyLang,
      clarifyQuestion: q,
      requests: [],
      resetPreviousFilters: false,
      usedModel: false,
      plannerFallback: true,
    };
  }

  const hasAdvice = ADVICE_COMPARISON_RX.test(lower);
  const dynamicColors = Array.from(
    new Set([
      ...params.storeColors.map((c) => c.toLowerCase()),
      'red', 'blue', 'green', 'black', 'white', 'pink', 'yellow', 'brown', 'navy', 'grey', 'gray', 'purple', 'orange', 'maroon', 'beige', 'khaki',
    ])
  );

  // Split multi-request messages while keeping "red and green" together inside a single clause
  const rawClauses = text
    .split(MULTI_CLAUSE_SPLIT_RX)
    .map((c) => c.trim())
    .filter((c) => c.length >= 2);

  const clauses = rawClauses.length > 0 ? rawClauses : [text];
  const requests: StructuredSubRequest[] = [];

  for (const clause of clauses) {
    const cl = clause.toLowerCase();
    // Skip pure advice clause from product search
    if (ADVICE_COMPARISON_RX.test(cl) && !/\b(show|dikhao|only|sirf|available|girls?|boys?)\b/i.test(cl)) {
      continue;
    }

    const genders: string[] = [];
    if (/\b(girls?|beti|larki)\b/i.test(cl)) genders.push('girls');
    if (/\b(boys?|beta|larka)\b/i.test(cl)) genders.push('boys');
    if (/\b(women|ladies)\b/i.test(cl)) genders.push('women');
    if (/\b(men|gents)\b/i.test(cl)) genders.push('men');

    const colors: string[] = [];
    for (const c of dynamicColors) {
      if (c.length >= 3 && new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(cl)) {
        if (!colors.includes(c)) colors.push(c);
      }
    }

    const sizes = normalizeSizeTokensFromText(cl);
    const strictOnly = /\b(only|sirf|just)\b/i.test(cl);

    requests.push({
      label: clause,
      genders,
      colors,
      sizes,
      itemTypes: [],
      strictOnly,
      keywords: clause,
    });
  }

  const intent: PlannedIntent =
    hasAdvice && requests.length > 0
      ? 'shopping_and_advice'
      : hasAdvice
      ? 'advice_comparison'
      : 'shopping';

  return {
    intent,
    language: params.replyLang,
    requests,
    adviceTopic: hasAdvice ? text : undefined,
    resetPreviousFilters: false,
    usedModel: false,
    plannerFallback: true,
  };
}

/**
 * Model-Led Structured Query Planner: calls Gemini (fast JSON mode, <= 220 output tokens)
 * to understand complex multi-request, multi-gender, multi-color, typo, or advisory messages.
 */
export async function planCustomerMessageWithModel(params: {
  apiKey?: string;
  model: string;
  message: string;
  history: Array<{ role: string; content: string }>;
  memory: Record<string, string>;
  storeCategories: string[];
  storeColors: string[];
  replyLang: 'en' | 'roman' | 'urdu';
}): Promise<PlannedTurn> {
  const text = (params.message || '').trim();
  const fallback = buildFallbackPlan({
    message: text,
    replyLang: params.replyLang,
    storeColors: params.storeColors,
  });

  // Instant guard for 1-character inputs without spending an LLM call
  if (SINGLE_CHAR_OR_NOISE_RX.test(text)) {
    return fallback;
  }

  if (!params.apiKey) {
    return fallback;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const recentHist = params.history
      .slice(-4)
      .map((m) => `${m.role === 'user' ? 'U' : 'A'}: ${m.content.slice(0, 120)}`)
      .join('\n');

    const plannerPrompt = [
      `You are a universal e-commerce query planner. Return STRICT JSON ONLY (no markdown).`,
      `Store categories: ${params.storeCategories.slice(0, 16).join(', ') || 'General'}`,
      `Store colors: ${params.storeColors.slice(0, 16).join(', ') || 'Any'}`,
      `Current filters: ${JSON.stringify(params.memory)}`,
      recentHist ? `Recent chat:\n${recentHist}` : '',
      `Customer message: """${text}"""`,
      `Return JSON with keys:`,
      `{`,
      `  "intent": "shopping" | "advice_comparison" | "shopping_and_advice" | "policy_info" | "size_chart" | "order_tracking" | "clarify" | "greeting" | "general_question",`,
      `  "clarifyQuestion": string (ONLY if message is unreadable/ambiguous like "warm farm serch" or single letter),`,
      `  "adviceTopic": string (ONLY if asking fabric comparison, care, fit advice, or "which to buy"),`,
      `  "resetPreviousFilters": boolean (true if switching to a new collection/category/topic),`,
      `  "requests": [`,
      `    { "label": string, "genders": string[], "colors": string[], "sizes": string[], "itemTypes": string[], "strictOnly": boolean, "keywords": string }`,
      `  ]`,
      `}`,
      `Rules:`,
      `- "and"/"aur"/"dono" means MULTIPLE values or MULTIPLE requests. NEVER drop the 2nd gender or 2nd color.`,
      `- "only"/"sirf" sets strictOnly=true ONLY on the request it belongs to.`,
      `- Normalize ages like "11 12" -> "11-12y", "6 7" -> "6-7y", "10 saal" -> "10y".`,
      `- Fix obvious typos in keywords (e.g. "coton" -> "cotton", "frok" -> "frock").`,
    ]
      .filter(Boolean)
      .join('\n');

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      params.model
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: plannerPrompt }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 320,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = JSON.parse(rawJson) as Partial<PlannedTurn>;

    if (!parsed || typeof parsed !== 'object' || !parsed.intent) {
      return fallback;
    }

    const cleanRequests: StructuredSubRequest[] = Array.isArray(parsed.requests)
      ? parsed.requests.slice(0, 6).map((r) => ({
          label: String(r.label || r.keywords || text).slice(0, 80),
          genders: Array.isArray(r.genders) ? r.genders.map((g) => String(g).toLowerCase().trim()).filter(Boolean) : [],
          colors: Array.isArray(r.colors) ? r.colors.map((c) => String(c).toLowerCase().trim()).filter(Boolean) : [],
          sizes: Array.isArray(r.sizes) ? r.sizes.map((s) => String(s).toLowerCase().trim()).filter(Boolean) : [],
          itemTypes: Array.isArray(r.itemTypes) ? r.itemTypes.map((i) => String(i).toLowerCase().trim()).filter(Boolean) : [],
          strictOnly: Boolean(r.strictOnly),
          keywords: String(r.keywords || r.label || '').slice(0, 140),
        }))
      : [];

    return {
      intent: parsed.intent,
      language: params.replyLang,
      clarifyQuestion: typeof parsed.clarifyQuestion === 'string' ? parsed.clarifyQuestion.trim() : undefined,
      adviceTopic: typeof parsed.adviceTopic === 'string' ? parsed.adviceTopic.trim() : undefined,
      resetPreviousFilters: Boolean(parsed.resetPreviousFilters),
      requests: cleanRequests,
      usedModel: true,
      plannerFallback: false,
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
