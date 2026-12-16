/**
 * Payment method label — ONE shared normalizer (RULE SSOT1).
 *
 * Order notes historically store raw codes (`BANKTRANSFER`, `banktransfer`,
 * `cod`, `Cash on delivery`) and every screen used to print them verbatim.
 * All storefront, admin, PDF and email surfaces now read labels from here so
 * the customer always sees clean, human-readable text.
 */

const PAYMENT_METHOD_ALIASES: Record<string, string> = {
  cod: 'Cash on Delivery',
  cash: 'Cash on Delivery',
  cashdelivery: 'Cash on Delivery',
  cashondelivery: 'Cash on Delivery',
  collectoncash: 'Cash on Delivery',
  bank: 'Bank Transfer',
  banktransfer: 'Bank Transfer',
  banktransfers: 'Bank Transfer',
  ibft: 'Bank Transfer',
  directbanktransfer: 'Bank Transfer',
  easypaisa: 'EasyPaisa',
  easyPaisa: 'EasyPaisa',
  jazzcash: 'JazzCash',
  nayapay: 'NayaPay',
  card: 'Card',
  creditcard: 'Card',
  debitcard: 'Card',
  creditdebitcard: 'Card',
  online: 'Online Payment',
};

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function formatPaymentMethodLabel(raw?: string | null): string {
  const value = (raw || '').trim();
  if (!value) return 'Cash on Delivery';

  const key = normalizeKey(value);
  if (PAYMENT_METHOD_ALIASES[key]) return PAYMENT_METHOD_ALIASES[key];

  if (key.includes('banktransfer')) return 'Bank Transfer';
  if (key.includes('jazzcash')) return 'JazzCash';
  if (key.includes('easypaisa')) return 'EasyPaisa';
  if (key.includes('nayapay')) return 'NayaPay';
  if (key.includes('cod') || key.includes('cashondelivery')) return 'Cash on Delivery';

  return value;
}

/** Find the last `Payment Method: …` line in free-form order notes. */
export function parsePaymentMethodFromNotes(notes?: string | null): string {
  let found = '';
  for (const line of (notes || '').split('\n')) {
    const trimmed = line.trim();
    if (/^payment method\s*:/i.test(trimmed)) {
      found = trimmed.replace(/^payment method\s*:/i, '').trim();
    }
  }
  return found;
}

export function extractPaymentMethodFromNotes(
  notes?: string | null,
  fallback: string | null = 'Cash on Delivery'
): string {
  const raw = parsePaymentMethodFromNotes(notes);
  if (raw) return formatPaymentMethodLabel(raw);
  return fallback === null ? '' : formatPaymentMethodLabel(fallback);
}

/**
 * Whether a payment method is collected before delivery (everything except
 * cash-on-delivery / pay-on-delivery options). Kept here so order creation,
 * admin detail and reporting all agree.
 */
export function isPrepaidPaymentMethod(raw?: string | null): boolean {
  const label = formatPaymentMethodLabel(raw);
  const key = normalizeKey(label);
  if (!key) return false;
  if (key.includes('cashondelivery') || key === 'cod' || key.includes('cash') || key.includes('delivery')) {
    return false;
  }
  return (
    key.includes('transfer') ||
    key.includes('bank') ||
    key.includes('nayapay') ||
    key.includes('easypaisa') ||
    key.includes('jazzcash') ||
    key.includes('card') ||
    key.includes('online')
  );
}

export function isCashOnDelivery(raw?: string | null): boolean {
  const key = normalizeKey(formatPaymentMethodLabel(raw));
  return key === 'cod' || key.includes('cashondelivery') || key === 'cash' || key.includes('cash');
}
