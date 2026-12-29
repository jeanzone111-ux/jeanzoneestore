export interface StructuredPaymentConfig {
  __v: 1;
  bank_name: string;
  show_bank_name: boolean;
  account_title: string;
  show_account_title: boolean;
  account_number: string;
  show_account_number: boolean;
  whatsapp_number: string;
  show_whatsapp: boolean;
  whatsapp_message: string;
  show_qr: boolean;
  qr_data: string;
  qr_label: string;
  custom_note: string;
  show_custom_note: boolean;
}

export const DEFAULT_WHATSAPP_PAYMENT_MSG =
  'Assalam-o-Alaikum! Main ne apnay order ki advance payment kar di hai, payment screenshot attach kar raha/rahi hoon.';

export function createEmptyPaymentConfig(): StructuredPaymentConfig {
  return {
    __v: 1,
    bank_name: '',
    show_bank_name: true,
    account_title: '',
    show_account_title: true,
    account_number: '',
    show_account_number: true,
    whatsapp_number: '',
    show_whatsapp: true,
    whatsapp_message: DEFAULT_WHATSAPP_PAYMENT_MSG,
    show_qr: false,
    qr_data: '',
    qr_label: 'Scan & Pay QR',
    custom_note: '',
    show_custom_note: true,
  };
}

/**
 * Parses either our structured JSON envelope OR legacy plain-text payment instructions
 * (e.g. "Bank Name : Meezan Bank\nAccount Title : JeanZon\nAccount Number : PK61...\n03704440072")
 * with 100% backward compatibility — zero DB migration required.
 */
export function parsePaymentInstructions(raw?: string | null): StructuredPaymentConfig {
  const base = createEmptyPaymentConfig();
  if (!raw || !raw.trim()) return base;

  const trimmed = raw.trim();
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as Partial<StructuredPaymentConfig>;
      if (parsed && typeof parsed === 'object' && parsed.__v === 1) {
        return {
          __v: 1,
          bank_name: String(parsed.bank_name || ''),
          show_bank_name: parsed.show_bank_name !== false,
          account_title: String(parsed.account_title || ''),
          show_account_title: parsed.show_account_title !== false,
          account_number: String(parsed.account_number || ''),
          show_account_number: parsed.show_account_number !== false,
          whatsapp_number: String(parsed.whatsapp_number || ''),
          show_whatsapp: parsed.show_whatsapp !== false,
          whatsapp_message: String(parsed.whatsapp_message || DEFAULT_WHATSAPP_PAYMENT_MSG),
          show_qr: Boolean(parsed.show_qr),
          qr_data: String(parsed.qr_data || ''),
          qr_label: String(parsed.qr_label || 'Scan & Pay QR'),
          custom_note: String(parsed.custom_note || ''),
          show_custom_note: parsed.show_custom_note !== false,
        };
      }
    } catch {
      // Fall through to plain-text parser
    }
  }

  // Legacy plain-text auto-parser (so existing stores like JeanZone work immediately without re-saving!)
  const lines = trimmed.split(/\r?\n/);
  const remaining: string[] = [];

  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      remaining.push('');
      continue;
    }

    const bankMatch = t.match(/^(?:bank\s*name|bank)\s*[:\-–]\s*(.+)$/i);
    if (bankMatch && !base.bank_name) {
      base.bank_name = bankMatch[1].trim();
      continue;
    }

    const titleMatch = t.match(/^(?:account\s*title|acc(?:ount)?\s*name|title)\s*[:\-–]\s*(.+)$/i);
    if (titleMatch && !base.account_title) {
      base.account_title = titleMatch[1].trim();
      continue;
    }

    const numMatch = t.match(
      /^(?:account\s*(?:number|no\.?)|acc(?:ount)?\s*#?|iban(?:\s*no\.?)?)\s*[:\-–]\s*(.+)$/i
    );
    if (numMatch && !base.account_number) {
      base.account_number = numMatch[1].trim();
      continue;
    }

    // Detect standalone Pakistani WhatsApp number in legacy instructions (e.g. "03704440072")
    const phoneMatch = t.match(/^(?:\+?92|0)?[\s-]*3\d{2}[\s-]*\d{3}[\s-]*\d{4}$/);
    if (phoneMatch && !base.whatsapp_number) {
      base.whatsapp_number = t;
      remaining.push(line);
      continue;
    }

    // Also detect inline phone number inside Urdu/English note
    if (!base.whatsapp_number) {
      const inlinePhone = t.match(/(?:\+?92|0)?3\d{2}[- ]?\d{7}\b/);
      if (inlinePhone) base.whatsapp_number = inlinePhone[0];
    }

    remaining.push(line);
  }

  base.custom_note = remaining.join('\n').trim();
  base.show_qr = false;
  base.show_whatsapp = Boolean(base.whatsapp_number);
  return base;
}

export function serializePaymentInstructions(cfg: StructuredPaymentConfig): string {
  const hasAny =
    cfg.bank_name.trim() ||
    cfg.account_title.trim() ||
    cfg.account_number.trim() ||
    cfg.whatsapp_number.trim() ||
    cfg.qr_data.trim() ||
    cfg.custom_note.trim();
  if (!hasAny) return '';
  return JSON.stringify({
    __v: 1,
    bank_name: cfg.bank_name.trim(),
    show_bank_name: cfg.show_bank_name,
    account_title: cfg.account_title.trim(),
    show_account_title: cfg.show_account_title,
    account_number: cfg.account_number.trim(),
    show_account_number: cfg.show_account_number,
    whatsapp_number: cfg.whatsapp_number.trim(),
    show_whatsapp: cfg.show_whatsapp,
    whatsapp_message: cfg.whatsapp_message.trim() || DEFAULT_WHATSAPP_PAYMENT_MSG,
    show_qr: cfg.show_qr,
    qr_data: cfg.qr_data.trim(),
    qr_label: cfg.qr_label.trim() || 'Scan & Pay QR',
    custom_note: cfg.custom_note.trim(),
    show_custom_note: cfg.show_custom_note,
  });
}

export function summarizePaymentInstructions(raw?: string | null): string {
  const cfg = parsePaymentInstructions(raw);
  const parts: string[] = [];
  if (cfg.show_bank_name && cfg.bank_name) parts.push(cfg.bank_name);
  if (cfg.show_account_title && cfg.account_title) parts.push(cfg.account_title);
  if (cfg.show_account_number && cfg.account_number) parts.push(cfg.account_number);
  if (cfg.show_qr && cfg.qr_data) parts.push('QR Enabled');
  if (cfg.show_whatsapp && cfg.whatsapp_number) parts.push(`WA: ${cfg.whatsapp_number}`);
  if (parts.length === 0 && cfg.show_custom_note && cfg.custom_note) return cfg.custom_note;
  return parts.join(' · ');
}
