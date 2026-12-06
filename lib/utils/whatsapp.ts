import { CartItem, Order, StoreSettings } from '@/lib/types';

export const formatPrice = (amount: number | undefined | null, symbol = 'Rs.'): string =>
  `${symbol} ${Math.round(amount ?? 0).toLocaleString('en-PK')}`;

interface GenericLineItem {
  quantity?: number;
  name?: string;
  title?: string;
  price?: number;
  unit_price?: number;
  total?: number;
  product?: { name?: string; title?: string } | null;
  selected_variant?: { size?: string | null; color?: string | null; custom_value?: string | null; material?: string | null } | null;
  selectedVariant?: { size?: string | null; color?: string | null; custom_value?: string | null; material?: string | null } | null;
  selected_modifiers?: Array<{ name?: string; title?: string }> | null;
}

export function formatVariantLabelList(
  variant?: { size?: string | null; color?: string | null; custom_value?: string | null; material?: string | null } | null
): string[] {
  if (!variant) return [];
  return [variant.color, variant.size, variant.material, variant.custom_value]
    .map((v) => (v || '').trim())
    .filter(Boolean);
}

export function formatContactItemLines(items: GenericLineItem[], symbol = 'Rs.'): string[] {
  return (items || []).map((item) => {
    const qty = Number(item.quantity ?? 1) || 1;
    const name = item.product?.name || item.product?.title || item.name || item.title || 'Item';
    const variant = item.selected_variant || item.selectedVariant;
    const variantParts = formatVariantLabelList(variant);
    const variantStr = variantParts.length ? ` (${variantParts.join(', ')})` : '';
    const modParts = (item.selected_modifiers || [])
      .map((m) => m.name || m.title)
      .filter(Boolean);
    const modifierStr = modParts.length ? ` + ${modParts.join(', ')}` : '';
    const unit = Number(item.unit_price ?? item.price ?? 0);
    const lineTotal = Number(item.total ?? unit * qty);
    const pricePart = lineTotal > 0 ? ` — ${formatPrice(lineTotal, symbol)}` : '';
    return `• ${qty}x ${name}${variantStr}${modifierStr}${pricePart}`;
  });
}

export function extractStructuredNotesFields(notes?: string | null): Record<string, string> {
  const map: Record<string, string> = {};
  if (!notes) return map;
  for (const raw of notes.split('\n')) {
    const idx = raw.indexOf(':');
    if (idx > 0) {
      const k = raw.substring(0, idx).trim().toLowerCase();
      const v = raw.substring(idx + 1).trim();
      if (v && !map[k]) map[k] = v;
    }
  }
  return map;
}

function buildSafeMailtoHref(email: string, subject: string, body: string): string {
  const safeEmail = encodeURIComponent(email.trim());
  const safeSubject = encodeURIComponent(subject);
  let safeBody = encodeURIComponent(body);
  // Prevent OS/Mail client URL overflow on huge 25+ item orders
  if (safeBody.length > 1650) {
    const trimmed = body.slice(0, 950) + '\n...\n(Full items list available on your store order link)';
    safeBody = encodeURIComponent(trimmed);
  }
  return `mailto:${safeEmail}?subject=${safeSubject}&body=${safeBody}`;
}

/**
 * CUSTOMER -> STORE Checkout WhatsApp Message (Customer POV).
 * Uses `settings.whatsapp_greeting` and `settings.whatsapp_footer`.
 */
export const generateWhatsAppMessage = (
  items: CartItem[],
  settings: StoreSettings
): string => {
  const lines = items.map((item) => {
    const variantParts = formatVariantLabelList(item.selected_variant);
    const variantStr = variantParts.length ? ` (${variantParts.join(', ')})` : '';
    const modifierStr = item.selected_modifiers.length
      ? ` + ${item.selected_modifiers.map((m) => m.name).join(', ')}`
      : '';

    const discountStr =
      item.discount_amount && item.discount_amount > 0
        ? ` (Discount: -${formatPrice(item.discount_amount, settings.currency_symbol)})`
        : '';

    return `• ${item.product.name}${variantStr}${modifierStr} x${item.quantity}${discountStr} = ${formatPrice(item.total, settings.currency_symbol)}`;
  });

  const total = items.reduce((sum, i) => sum + i.total, 0);

  return [
    `*${settings.store_name}*`,
    ``,
    settings.whatsapp_greeting,
    ``,
    ...lines,
    ``,
    `*Total: ${formatPrice(total, settings.currency_symbol)}*`,
    ``,
    settings.whatsapp_footer,
  ].join('\n');
};

export const cleanWhatsAppPhone = (phone: string | null | undefined): string => {
  if (!phone) return '';

  let clean = phone.replace(/\D/g, '');
  if (clean.startsWith('00')) clean = clean.slice(2);

  if (clean.startsWith('0') && clean.length === 11) {
    clean = '92' + clean.slice(1);
  } else if (clean.startsWith('3') && clean.length === 10) {
    clean = '92' + clean;
  } else if (clean.startsWith('922') && clean.length === 11) {
    clean = '9232' + clean.slice(3);
  } else if (clean.startsWith('920') && clean.length === 13) {
    clean = '92' + clean.slice(3);
  }

  return clean;
};

export const buildWhatsAppURL = (phone: string, message: string): string => {
  const cleanPhone = cleanWhatsAppPhone(phone);
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
};

export interface AbandonedCartWhatsAppInput {
  sessionId?: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  customerEmail?: string | null;
  customerAddress?: string | null;
  customerCity?: string | null;
  checkoutUrl?: string | null;
  subtotal: number;
  items: Array<GenericLineItem>;
}

/**
 * ADMIN -> CUSTOMER Abandoned Cart Recovery Message (strictly Admin/Store Team POV).
 * Never reuses customer checkout `settings.whatsapp_footer`.
 */
export const formatAbandonedCartRecoveryMessage = (
  cart: AbandonedCartWhatsAppInput,
  settings?: Pick<StoreSettings, 'store_name' | 'currency_symbol' | 'store_url'> | null
): { storeName: string; subject: string; message: string } => {
  const storeName = settings?.store_name || process.env.NEXT_PUBLIC_BRAND_NAME || 'Our Store';
  const symbol = settings?.currency_symbol || 'Rs.';
  const customerName = cart.customerName?.trim() || 'Customer';
  const itemLines = formatContactItemLines(cart.items || [], symbol);

  const siteBase = (settings?.store_url || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '');
  const recoveryUrl = cart.checkoutUrl?.trim() || (siteBase ? `${siteBase}/cart?step=checkout` : '');
  const addressStr = [cart.customerAddress?.trim(), cart.customerCity?.trim()].filter(Boolean).join(', ');

  const lines = [
    `Assalam-o-Alaikum ${customerName}! This is the *${storeName} Team*.`,
    `We noticed you left these items in your shopping cart:`,
    '',
    ...(itemLines.length > 0 ? itemLines : ['• Saved cart items']),
    '',
    `Estimated Total: ${formatPrice(cart.subtotal, symbol)}`,
    ...(addressStr ? [`Delivery Address: ${addressStr}`] : []),
    ...(recoveryUrl ? [`Complete your order here: ${recoveryUrl}`] : []),
    '',
    `Reply YES or complete your order via the link above, and our team will pack and dispatch it right away!`,
    '',
    `Warm regards,`,
    `${storeName} Team`,
  ];

  const shortRef = cart.sessionId ? ` (#${cart.sessionId.replace('cs_', '').slice(0, 8)})` : '';
  return {
    storeName,
    subject: `Complete your saved cart at ${storeName}${shortRef}`,
    message: lines.join('\n'),
  };
};

export const buildAbandonedCartWhatsAppURL = (
  cart: AbandonedCartWhatsAppInput,
  settings?: Pick<StoreSettings, 'store_name' | 'currency_symbol' | 'store_url'> | null
): string => {
  const { message } = formatAbandonedCartRecoveryMessage(cart, settings);
  return buildWhatsAppURL(cart.customerPhone || '', message);
};

export const buildAbandonedCartEmailURL = (
  cart: AbandonedCartWhatsAppInput,
  settings?: Pick<StoreSettings, 'store_name' | 'currency_symbol' | 'store_url'> | null,
  emailOverride?: string | null
): string => {
  const email = (emailOverride ?? cart.customerEmail ?? '').trim();
  if (!email.includes('@')) return '';
  const { subject, message } = formatAbandonedCartRecoveryMessage(cart, settings);
  return buildSafeMailtoHref(email, subject, message);
};

/**
 * ADMIN -> CUSTOMER Order Update / Follow-up Message (strictly Admin/Store Team POV).
 * Never reuses customer checkout `settings.whatsapp_footer`.
 */
export function formatOrderContactMessage(
  order: Order,
  settings?: Pick<StoreSettings, 'store_name' | 'currency_symbol' | 'store_url'> | null
): { storeName: string; subject: string; message: string } {
  const storeName = (settings?.store_name || process.env.NEXT_PUBLIC_BRAND_NAME || 'Our Store').trim();
  const symbol = (settings?.currency_symbol || 'Rs.').trim();
  const customerName = order.customer_name?.trim() || 'Customer';
  const totalAmount = Math.round(Number(order.total ?? 0));

  const runtimeOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const siteBase = (settings?.store_url || runtimeOrigin || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/+$/, '');
  const orderTrackUrl =
    order.access_token && siteBase
      ? `${siteBase}/order/${order.access_token}`
      : (order.tracking_url?.trim() || '');

  const summaryLine = `Hello ${customerName}, we are contacting you regarding your ${storeName} ${order.order_number} for ${symbol}${totalAmount}.`;
  const message = orderTrackUrl ? `${summaryLine}\n${orderTrackUrl}` : summaryLine;

  return {
    storeName,
    subject: `Order #${order.order_number} Update — ${storeName}`,
    message,
  };
}

export const buildOrderWhatsAppURL = (
  order: Order,
  settings?: Pick<StoreSettings, 'store_name' | 'currency_symbol' | 'store_url'> | null
): string => {
  if (!order.customer_phone) return '';
  const { message } = formatOrderContactMessage(order, settings);
  return buildWhatsAppURL(order.customer_phone, message);
};

export const buildOrderEmailURL = (
  order: Order,
  settings?: Pick<StoreSettings, 'store_name' | 'currency_symbol' | 'store_url'> | null,
  emailOverride?: string | null
): string => {
  const fields = extractStructuredNotesFields(order.notes);
  const email = (emailOverride ?? order.customer_email ?? fields['contact'] ?? '').trim();
  if (!email.includes('@')) return '';
  const { subject, message } = formatOrderContactMessage(order, settings);
  return buildSafeMailtoHref(email, subject, message);
};

/**
 * ADMIN -> CUSTOMER direct WhatsApp/Email outreach (Customers Directory, Leads, Contact Replies).
 */
export function buildAdminCustomerDirectWhatsAppURL(
  customer: { name?: string | null; phone?: string | null },
  storeName?: string | null
): string {
  if (!customer.phone) return '';
  const brand = (storeName || process.env.NEXT_PUBLIC_BRAND_NAME || 'Our Store').trim();
  const who = customer.name?.trim() || 'Valued Customer';
  const msg = `Assalam-o-Alaikum ${who}! This is the ${brand} Team reaching out to assist you.\nPlease let us know if you need help with any product or order.\n\nWarm regards,\n${brand} Team`;
  return buildWhatsAppURL(customer.phone, msg);
}

export function buildAdminCustomerDirectEmailURL(
  customer: { name?: string | null; email?: string | null },
  storeName?: string | null
): string {
  const email = (customer.email || '').trim();
  if (!email.includes('@')) return '';
  const brand = (storeName || process.env.NEXT_PUBLIC_BRAND_NAME || 'Our Store').trim();
  const who = customer.name?.trim() || 'Valued Customer';
  const body = `Assalam-o-Alaikum ${who},\n\nThis is the ${brand} Team reaching out to assist you.\nPlease let us know if you need any help with products, sizing, or orders.\n\nWarm regards,\n${brand} Team`;
  return buildSafeMailtoHref(email, `Hello from ${brand}`, body);
}

export function buildAdminLeadWhatsAppURL(
  lead: { name?: string | null; phone?: string | null; source_type?: string | null },
  storeName?: string | null
): string {
  if (!lead.phone) return '';
  const brand = (storeName || process.env.NEXT_PUBLIC_BRAND_NAME || 'Our Store').trim();
  const who = lead.name?.trim() || 'there';
  const isCheckout = lead.source_type === 'checkout' || lead.source_type === 'order';
  const msg = isCheckout
    ? `Assalam-o-Alaikum ${who}! This is the ${brand} Team. We noticed you visited our checkout recently — let us know if you would like us to confirm your order or share our latest offers.\n\nWarm regards,\n${brand} Team`
    : `Assalam-o-Alaikum ${who}! This is the ${brand} Team. Thank you for connecting with us! Let us know if you would like any help claiming your offer or placing your order.\n\nWarm regards,\n${brand} Team`;
  return buildWhatsAppURL(lead.phone, msg);
}

export function buildAdminLeadEmailURL(
  emailRaw?: string | null,
  storeName?: string | null,
  name?: string | null
): string {
  const email = (emailRaw || '').trim();
  if (!email.includes('@')) return '';
  const brand = (storeName || process.env.NEXT_PUBLIC_BRAND_NAME || 'Our Store').trim();
  const who = name?.trim() || 'Valued Customer';
  const body = `Assalam-o-Alaikum ${who},\n\nThank you for subscribing to ${brand}! We would love to share our latest collections and exclusive offers with you.\nLet us know if you need any assistance.\n\nWarm regards,\n${brand} Team`;
  return buildSafeMailtoHref(email, `Special Offers from ${brand}`, body);
}

export function buildAdminContactReplyEmailURL(
  msg: { name?: string | null; email?: string | null; subject?: string | null },
  storeName?: string | null
): string {
  const email = (msg.email || '').trim();
  if (!email.includes('@')) return '';
  const brand = (storeName || process.env.NEXT_PUBLIC_BRAND_NAME || 'Our Store').trim();
  const who = msg.name?.trim() || 'Customer';
  const subj = msg.subject?.trim() ? `Re: ${msg.subject.trim()} — ${brand}` : `Reply from ${brand} Support`;
  const body = `Assalam-o-Alaikum ${who},\n\nThank you for contacting ${brand}${msg.subject ? ` regarding "${msg.subject.trim()}"` : ''}.\n\n[Write your reply here]\n\nWarm regards,\n${brand} Support Team`;
  return buildSafeMailtoHref(email, subj, body);
}
