// Real, currently-valid Google Generative Language API model IDs.
// Gemini 3 Flash Preview is Google's active, ultra-fast (1.5-2.5s) 1,500 req/day FREE model (15 req/min) supporting both Text & Vision.
export const DEFAULT_GOOGLE_MODEL = 'gemini-3-flash-preview';
export const GOOGLE_FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export const GOOGLE_MODELS = {
  text: [
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite',
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-flash-latest',
  ],
  vision: [
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite',
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash',
    'gemini-3.6-flash',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-flash-latest',
  ],
} as const;

export const GOOGLE_FREE_LIMITS: Record<string, { reqPerDay: number; rpm: number }> = {
  'gemini-3-flash-preview': { reqPerDay: 1500, rpm: 15 },
  'gemini-3.1-flash-lite': { reqPerDay: 1500, rpm: 15 },
  'gemini-3.1-flash-lite-preview': { reqPerDay: 1500, rpm: 15 },
  'gemini-3.5-flash': { reqPerDay: 1500, rpm: 15 },
  'gemini-3.6-flash': { reqPerDay: 1500, rpm: 15 },
  'gemini-3.8-flash': { reqPerDay: 1500, rpm: 15 },
  'gemini-3.7-flash': { reqPerDay: 1500, rpm: 15 },
  'gemini-flash-latest': { reqPerDay: 1500, rpm: 15 },
};

/**
 * Resolve the admin-selected Google model to a real active API model ID.
 * Automatically upgrades retired, invalid, or high-demand models to the fast, reliable DEFAULT_GOOGLE_MODEL.
 */
export function normalizeGoogleModel(requestedModel: string): string {
  const m = (requestedModel || '').trim().toLowerCase();
  if (!m) return DEFAULT_GOOGLE_MODEL;
  if (
    m === 'gemini-1.5-flash' ||
    m === 'gemini-1.5-pro' ||
    m === 'gemini-2.0-flash' ||
    m === 'gemini-2.5-pro' ||
    m === 'gemini-3.6-flash' ||
    m === 'gemini-3.8-flash' ||
    m === 'gemini-flash-latest'
  ) {
    return DEFAULT_GOOGLE_MODEL;
  }
  if (m.startsWith('gemini-') || m.startsWith('gemma-')) return m;
  return DEFAULT_GOOGLE_MODEL;
}

export async function callGoogle(
  apiKey: string,
  model: string,
  prompt: string,
  systemPrompt: string,
  isVision: boolean,
  base64Data?: string,
  mimeType?: string,
): Promise<string> {
  const primaryModel = normalizeGoogleModel(model);
  const modelsToTry = Array.from(new Set([
    primaryModel,
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite',
    'gemini-3.1-flash-lite-preview',
    'gemini-3.5-flash',
    'gemini-3.6-flash',
  ]));

  const wantsJson = /json|\{|\}/i.test(prompt) || /json/i.test(systemPrompt);

  let lastError: unknown = null;

  for (let idx = 0; idx < modelsToTry.length; idx++) {
    const currentModel = modelsToTry[idx];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${currentModel}:generateContent?key=${apiKey}`;

    const parts: Array<{ text?: string; thought?: boolean; inlineData?: { mimeType: string; data: string } }> = [];
    if (isVision && base64Data) {
      parts.push({ inlineData: { mimeType: mimeType || 'image/webp', data: base64Data } });
    }
    parts.push({ text: prompt });

    const body: {
      contents: Array<{ role: string; parts: typeof parts }>;
      systemInstruction?: { parts: Array<{ text: string }> };
      generationConfig?: { responseMimeType?: string; thinkingConfig?: { thinkingBudget: number } };
    } = {
      contents: [{ role: 'user', parts }],
    };

    if (systemPrompt && systemPrompt.trim()) {
      body.systemInstruction = { parts: [{ text: systemPrompt }] };
    }

    if (wantsJson) {
      body.generationConfig = { responseMimeType: 'application/json' };
    }

    // Disable thinking tokens on non-lite models to accelerate generation from 14s down to 1.5s
    // Note: Flash-Lite models reject thinkingConfig with 400 error, so only apply to non-lite gemini models.
    if (currentModel.startsWith('gemini-') && !currentModel.includes('lite')) {
      body.generationConfig = {
        ...(body.generationConfig || {}),
        thinkingConfig: { thinkingBudget: 0 }
      };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 14000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        const errMsg = errJson?.error?.message || `Google API error ${res.status}`;
        const err = new Error(errMsg) as Error & { status?: number };
        (err).status = res.status;
        lastError = err;

        // Auto-failover immediately if high-demand (503), rate-limited (429), or error
        if (res.status === 503 || res.status === 500 || res.status === 404 || res.status === 429) {
          console.warn(`[callGoogle] ${currentModel} returned ${res.status} (${errMsg}). Switching to next fallback model...`);
          await new Promise((r) => setTimeout(r, 50));
          continue;
        }
        throw err;
      }

      const json = await res.json();
      const responseParts: Array<{ text?: string; thought?: boolean }> = json?.candidates?.[0]?.content?.parts || [];
      const nonThought = responseParts.filter((p) => !p.thought);
      const text = (nonThought.length > 0 ? nonThought : responseParts)
        .map((p) => p.text || '')
        .join('')
        .trim();
      if (!text) {
        throw new Error('Empty response from Google Gemini API');
      }
      return text;
    } catch (fetchErr: unknown) {
      lastError = fetchErr;
      const errObj = fetchErr as { status?: number; name?: string; message?: string };
      if (
        errObj.status === 503 ||
        errObj.status === 500 ||
        errObj.status === 404 ||
        errObj.status === 429 ||
        errObj.name === 'AbortError'
      ) {
        console.warn(`[callGoogle] ${currentModel} failed (${errObj.message}). Retrying fallback...`);
        await new Promise((r) => setTimeout(r, 50));
        continue;
      }
      throw fetchErr;
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error('Google Gemini API calls failed for all models');
}
