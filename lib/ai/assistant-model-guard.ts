/**
 * Model availability & deprecation guard for the Universal AI Shopping Assistant.
 * Never hardcodes a model over store settings — instead warns admins clearly when
 * a configured model is deprecated/restricted and offers a 1-click recommended switch,
 * while guiding runtime fallback to deterministic Postgres plain search.
 */

export interface ModelWarningInfo {
  severity: 'error' | 'warning';
  model: string;
  provider: string;
  reason: string;
  recommendedProvider: string;
  recommendedModel: string;
}

const UNAVAILABLE_OR_DEPRECATED_MODELS: Record<
  string,
  { reason: string; recommendedProvider: string; recommendedModel: string; severity: 'error' | 'warning' }
> = {
  'gemini-2.5-flash-lite': {
    severity: 'error',
    reason:
      'Google Gemini 2.5 Flash-Lite returns 404 ("no longer available to new users") on new/express API keys. Switch to Gemini 3.5 Flash-Lite so AI replies do not fall back to plain search.',
    recommendedProvider: 'gemini',
    recommendedModel: 'gemini-3.5-flash-lite',
  },
  'gemini-1.5-flash': {
    severity: 'error',
    reason: 'Gemini 1.5 Flash is retired by Google. Switch to Gemini 3.5 Flash-Lite.',
    recommendedProvider: 'gemini',
    recommendedModel: 'gemini-3.5-flash-lite',
  },
  'gemini-1.5-pro': {
    severity: 'error',
    reason: 'Gemini 1.5 Pro is retired by Google. Switch to Gemini 3.5 Flash-Lite or Gemini 3 Flash Preview.',
    recommendedProvider: 'gemini',
    recommendedModel: 'gemini-3.5-flash-lite',
  },
  'gemini-2.0-flash': {
    severity: 'warning',
    reason: 'Gemini 2.0 Flash is legacy/deprecated. Switch to Gemini 3.5 Flash-Lite for reliable uptime.',
    recommendedProvider: 'gemini',
    recommendedModel: 'gemini-3.5-flash-lite',
  },
  'llama-3.3-70b-versatile': {
    severity: 'warning',
    reason: 'Groq llama-3.3-70b-versatile has moved to Enterprise tiers on many keys. Verify via "Test Key" or switch to Gemini 3.5 Flash-Lite / Llama 4 Scout.',
    recommendedProvider: 'gemini',
    recommendedModel: 'gemini-3.5-flash-lite',
  },
};

export function getModelAvailabilityWarning(
  provider: string | null | undefined,
  model: string | null | undefined
): ModelWarningInfo | null {
  const cleanModel = (model || '').trim().toLowerCase();
  const cleanProvider = (provider || '').trim().toLowerCase() || 'gemini';
  if (!cleanModel) return null;
  const hit = UNAVAILABLE_OR_DEPRECATED_MODELS[cleanModel];
  if (!hit) return null;
  return {
    severity: hit.severity,
    model: cleanModel,
    provider: cleanProvider,
    reason: hit.reason,
    recommendedProvider: hit.recommendedProvider,
    recommendedModel: hit.recommendedModel,
  };
}

export function isModelUnavailableError(err: unknown): boolean {
  const msg = String(err instanceof Error ? err.message : err || '').toLowerCase();
  return (
    /\b404\b/.test(msg) ||
    /no longer available|not found|deprecated|model.*not.*exist|model.*unsupported|does not exist|decommissioned/i.test(
      msg
    )
  );
}
