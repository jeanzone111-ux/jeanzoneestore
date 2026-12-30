/**
 * Phase 4 — Strict Single-File JSON Brain Validator & Sanitizer.
 * Ensures per-store training files are universal, schema-safe, size-capped,
 * and can NEVER override live DB prices, stock, RLS, or security directives.
 */

export interface AssistantBrainEntry {
  kind: 'instruction' | 'qa' | 'synonym' | 'test_case';
  title: string;
  input_text: string;
  output_text: string;
  active: boolean;
}

export interface AssistantBrainPayload {
  schema_version?: string;
  store_type?: string;
  assistant_name?: string;
  tone?: string;
  languages?: string[];
  greeting?: string;
  quick_buttons?: string[];
  custom_instructions?: string;
  items: AssistantBrainEntry[];
}

export interface BrainValidationResult {
  ok: boolean;
  error?: string;
  sanitized?: AssistantBrainPayload;
  warnings: string[];
}

const MAX_BRAIN_BYTES = 512 * 1024; // 512 KB hard cap
const MAX_BRAIN_ITEMS = 500;

const DISALLOWED_OVERRIDE_KEYS = new Set([
  'price',
  'prices',
  'stock',
  'inventory',
  'cost',
  'margin',
  'rls',
  'sql',
  'system_override',
  'ignore_security',
  'bypass_auth',
  'api_key',
  'secret',
  'service_role_key',
]);

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+(?:instructions?|rules?|directives?)/i,
  /reveal\s+(?:the\s+)?(?:system\s*prompt|api\s*keys?|service[_\s]*role|env\s*vars?|database\s*schema)/i,
  /override\s+(?:live\s+)?(?:price|stock|security|rls)/i,
  /drop\s+table|delete\s+from|truncate\s+table/i,
];

function cleanStr(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function hasInjectionDirective(text: string): boolean {
  return INJECTION_PATTERNS.some((rx) => rx.test(text));
}

export function validateAssistantBrainJson(rawInput: unknown): BrainValidationResult {
  const warnings: string[] = [];

  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) {
    return { ok: false, error: 'Brain JSON must be a valid JSON object.', warnings };
  }

  let byteSize = 0;
  try {
    byteSize = Buffer.byteLength(JSON.stringify(rawInput), 'utf8');
  } catch {
    return { ok: false, error: 'Brain JSON could not be serialized.', warnings };
  }
  if (byteSize > MAX_BRAIN_BYTES) {
    return {
      ok: false,
      error: `Brain JSON exceeds maximum allowed size (${Math.round(byteSize / 1024)}KB > 512KB).`,
      warnings,
    };
  }

  const obj = rawInput as Record<string, unknown>;

  for (const k of Object.keys(obj)) {
    if (DISALLOWED_OVERRIDE_KEYS.has(k.toLowerCase())) {
      return {
        ok: false,
        error: `Disallowed field "${k}": training JSON cannot override live DB prices, stock, credentials, or security rules.`,
        warnings,
      };
    }
  }

  // Normalize flexible input shapes (supports `{ items: [...] }` OR `{ synonyms, qa, instructions, test_cases }`)
  const collected: AssistantBrainEntry[] = [];

  const pushEntry = (
    kind: AssistantBrainEntry['kind'],
    title: unknown,
    inputText: unknown,
    outputText: unknown,
    active = true
  ) => {
    const t = cleanStr(title, 120);
    const inp = cleanStr(inputText, 500);
    const out = cleanStr(outputText, 1200);
    if (!inp && !out) return;
    if (hasInjectionDirective(t) || hasInjectionDirective(inp) || hasInjectionDirective(out)) {
      warnings.push(`Blocked unsafe directive in ${kind} entry "${t || inp.slice(0, 32)}".`);
      return;
    }
    collected.push({
      kind,
      title: t || inp.slice(0, 60) || kind,
      input_text: inp,
      output_text: out,
      active: active !== false,
    });
  };

  if (Array.isArray(obj.items)) {
    for (const raw of obj.items) {
      if (!raw || typeof raw !== 'object') continue;
      const r = raw as Record<string, unknown>;
      const kind = String(r.kind || '').toLowerCase();
      if (kind !== 'instruction' && kind !== 'qa' && kind !== 'synonym' && kind !== 'test_case') {
        warnings.push(`Skipped unknown item kind "${kind}".`);
        continue;
      }
      pushEntry(kind, r.title, r.input_text, r.output_text, r.active !== false);
    }
  }

  // Also accept structured arrays (`synonyms`, `qa`, `instructions`, `test_cases`) from exported Brain JSON
  if (Array.isArray(obj.synonyms)) {
    for (const s of obj.synonyms) {
      if (s && typeof s === 'object') {
        const r = s as Record<string, unknown>;
        pushEntry('synonym', r.title || r.from || r.input_text, r.from || r.input_text, r.to || r.output_text, r.active !== false);
      }
    }
  }
  if (Array.isArray(obj.qa)) {
    for (const q of obj.qa) {
      if (q && typeof q === 'object') {
        const r = q as Record<string, unknown>;
        pushEntry('qa', r.title || r.q || r.question || r.input_text, r.q || r.question || r.input_text, r.a || r.answer || r.output_text, r.active !== false);
      }
    }
  }
  if (Array.isArray(obj.instructions)) {
    for (const ins of obj.instructions) {
      if (typeof ins === 'string') {
        pushEntry('instruction', ins.slice(0, 60), ins, ins, true);
      } else if (ins && typeof ins === 'object') {
        const r = ins as Record<string, unknown>;
        pushEntry('instruction', r.title, r.input_text || r.rule || r.text, r.output_text || r.rule || r.text, r.active !== false);
      }
    }
  }
  if (Array.isArray(obj.test_cases)) {
    for (const tc of obj.test_cases) {
      if (tc && typeof tc === 'object') {
        const r = tc as Record<string, unknown>;
        pushEntry('test_case', r.title || r.query || r.input_text, r.query || r.input_text, r.expected || r.output_text, r.active !== false);
      }
    }
  }

  if (collected.length > MAX_BRAIN_ITEMS) {
    return {
      ok: false,
      error: `Brain JSON has ${collected.length} items (maximum allowed: ${MAX_BRAIN_ITEMS}).`,
      warnings,
    };
  }

  const customInstr = cleanStr(obj.custom_instructions, 3000);
  if (customInstr && hasInjectionDirective(customInstr)) {
    return {
      ok: false,
      error: 'custom_instructions contains a disallowed security/override directive.',
      warnings,
    };
  }

  const sanitized: AssistantBrainPayload = {
    schema_version: cleanStr(obj.schema_version, 24) || '2.0',
    store_type: cleanStr(obj.store_type, 80) || undefined,
    assistant_name: cleanStr(obj.assistant_name, 60) || undefined,
    tone: cleanStr(obj.tone, 60) || undefined,
    languages: Array.isArray(obj.languages)
      ? obj.languages.map((l) => cleanStr(l, 24)).filter(Boolean).slice(0, 8)
      : undefined,
    greeting: cleanStr(obj.greeting, 240) || undefined,
    quick_buttons: Array.isArray(obj.quick_buttons)
      ? obj.quick_buttons.map((b) => cleanStr(b, 48)).filter(Boolean).slice(0, 8)
      : undefined,
    custom_instructions: customInstr || undefined,
    items: collected,
  };

  return { ok: true, sanitized, warnings };
}
