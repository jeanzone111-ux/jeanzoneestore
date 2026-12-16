import { getSiteUrl } from '@/lib/site-url-server';
import { formatPrice, cleanWhatsAppPhone } from '@/lib/utils/whatsapp';
import { StoreSettings } from '@/lib/types';
import {
  buildEmailSingleLineTitleHtml,
  EmailThemeTokens,
  escapeEmailHtml,
  resolveEmailLogoUrl,
  resolveEmailTheme,
  toAbsoluteEmailUrl,
} from './theme';

interface LooseImageObject {
  url?: string;
  is_primary?: boolean;
  isPrimary?: boolean;
}

interface LooseVariant {
  id?: string;
  color?: string | null;
  size?: string | null;
  material?: string | null;
  custom_option?: string | null;
  custom_value?: string | null;
  sku?: string | null;
  price?: number;
  compare_price?: number;
  stock?: number;
  image_url?: string | null;
  imageUrl?: string | null;
}

interface LooseProduct {
  id?: string;
  name?: string;
  title?: string;
  slug?: string;
  sku?: string | null;
  price?: number;
  compare_price?: number;
  stock?: number;
  image_url?: string | null;
  image?: string | null;
  images?: Array<LooseImageObject | string> | null;
  variant?: LooseVariant | null;
}

interface LooseOrderItem {
  name?: string;
  title?: string;
  slug?: string;
  quantity?: number;
  unit_price?: number;
  unitPrice?: number;
  price?: number;
  total?: number;
  discount_amount?: number;
  discountAmount?: number;
  added_later?: boolean;
  image_url?: string;
  imageUrl?: string;
  image?: string;
  variant_image?: string;
  variantImage?: string;
  color?: string;
  size?: string;
  material?: string;
  sku?: string;
  product?: LooseProduct | null;
  selected_variant?: LooseVariant | null;
  selectedVariant?: LooseVariant | null;
  selected_modifiers?: Array<{ name?: string; title?: string }> | null;
  selectedModifiers?: Array<{ name?: string; title?: string }> | null;
}

function extractFirstProductImage(product?: LooseProduct | null): string {
  if (!product) return '';
  if (product.variant?.image_url) return product.variant.image_url;
  if (product.variant?.imageUrl) return product.variant.imageUrl;
  const imgs = Array.isArray(product.images) ? product.images : [];
  if (imgs.length > 0) {
    const primaryObj = imgs.find(
      (img): img is LooseImageObject =>
        typeof img === 'object' && img !== null && Boolean(img.is_primary || img.isPrimary)
    );
    if (primaryObj?.url) return primaryObj.url;
    const first = imgs[0];
    if (typeof first === 'string') return first;
    if (first && typeof first === 'object' && first.url) return first.url;
  }
  return product.image_url || product.image || '';
}

function buildVariantTagsHtml(
  variant: LooseVariant | null | undefined,
  fallbackFields: { color?: string; size?: string; material?: string; sku?: string },
  subtleBg: string,
  borderColor: string,
  textSecondary: string
): string {
  const parts: string[] = [];
  const color = (variant?.color || fallbackFields.color || '').trim();
  const size = (variant?.size || fallbackFields.size || '').trim();
  const material = (variant?.material || fallbackFields.material || '').trim();
  const customVal = (variant?.custom_value || '').trim();
  const sku = (variant?.sku || fallbackFields.sku || '').trim();

  if (color) parts.push(`Color: ${color}`);
  if (size) parts.push(`Size: ${size}`);
  if (material) parts.push(`Material: ${material}`);
  if (customVal) {
    parts.push(variant?.custom_option ? `${variant.custom_option}: ${customVal}` : customVal);
  }
  if (sku) parts.push(`SKU: ${sku}`);

  return parts
    .map(
      (label) =>
        `<span style="display: inline-block; background-color: ${subtleBg}; border: 1px solid ${borderColor}; color: ${textSecondary}; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; margin: 2px 4px 2px 0; line-height: 1.4;">${escapeEmailHtml(label)}</span>`
    )
    .join('');
}

export function renderOrderItemsTable(
  items: unknown[],
  currencySymbol = 'Rs.',
  siteUrl = '',
  theme?: EmailThemeTokens
): string {
  if (!items || items.length === 0) return '';

  const textPrimary = theme?.textPrimary || '#1e293b';
  const textSecondary = theme?.textSecondary || '#64748b';
  const borderColor = theme?.borderColor || '#e2e8f0';
  const subtleBg = theme?.subtleBg || '#f8fafc';
  const priceColor = theme?.price || theme?.primary || '#0f172a';
  const cleanSiteUrl = (siteUrl || '').replace(/\/+$/, '');

  return items
    .map((raw) => {
      const item = (raw || {}) as LooseOrderItem;
      const product = item.product || null;
      const variant = item.selected_variant || item.selectedVariant || product?.variant || null;
      const itemName = product?.name || product?.title || item.name || item.title || 'Product';
      const itemSlug = product?.slug || item.slug || '';

      const rawImg =
        variant?.image_url ||
        variant?.imageUrl ||
        item.variant_image ||
        item.variantImage ||
        item.image_url ||
        item.imageUrl ||
        item.image ||
        extractFirstProductImage(product);

      const imgUrl = toAbsoluteEmailUrl(rawImg, cleanSiteUrl);
      const productUrl =
        cleanSiteUrl && itemSlug ? `${cleanSiteUrl}/product/${encodeURIComponent(itemSlug)}` : '';

      const variantTagsHtml = buildVariantTagsHtml(
        variant,
        {
          color: item.color,
          size: item.size,
          material: item.material,
          sku: item.sku || product?.sku || undefined,
        },
        subtleBg,
        borderColor,
        textSecondary
      );

      const mods = item.selected_modifiers || item.selectedModifiers || [];
      const modifierDetails = mods
        .map((m) => m.name || m.title || '')
        .filter(Boolean)
        .join(', ');

      const qty = Math.max(1, Number(item.quantity ?? 1) || 1);
      const unitPrice = Number(item.unit_price ?? item.unitPrice ?? item.price ?? product?.price ?? 0);
      const discountAmt = Number(item.discount_amount ?? item.discountAmount ?? 0);
      const lineTotal =
        item.total !== undefined && item.total !== null
          ? Number(item.total)
          : Math.max(0, unitPrice * qty - discountAmt);

      const singleLineTitleHtml = buildEmailSingleLineTitleHtml({
        name: itemName,
        url: productUrl,
        color: textPrimary,
        fontSize: '13.5px',
        fontWeight: '700',
        marginBottom: '5px',
      });

      const metaLeftHtml = [
        item.added_later
          ? `<span style="display: inline-block; background-color: #fef2f2; color: #ef4444; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px; margin: 2px 4px 2px 0; border: 1px solid #fecaca;">Added Later</span>`
          : '',
        variantTagsHtml,
        modifierDetails
          ? `<span style="display: block; margin-top: 2px; color: #10b981; font-size: 11.5px; font-weight: 600;">+ ${escapeEmailHtml(modifierDetails)}</span>`
          : '',
      ]
        .filter(Boolean)
        .join('');

      return `
      <tr style="border-bottom: 1px solid ${borderColor};">
        <td width="64" valign="middle" style="padding: 12px 10px 12px 0; width: 64px; vertical-align: middle;">
          ${
            imgUrl
              ? productUrl
                ? `<a href="${escapeEmailHtml(productUrl)}" target="_blank" style="display: block; text-decoration: none;"><img src="${escapeEmailHtml(imgUrl)}" alt="${escapeEmailHtml(itemName)}" width="56" height="56" style="width: 56px; height: 56px; object-fit: cover; border-radius: 10px; border: 1px solid ${borderColor}; display: block; background-color: ${subtleBg};" /></a>`
                : `<img src="${escapeEmailHtml(imgUrl)}" alt="${escapeEmailHtml(itemName)}" width="56" height="56" style="width: 56px; height: 56px; object-fit: cover; border-radius: 10px; border: 1px solid ${borderColor}; display: block; background-color: ${subtleBg};" />`
              : `<div style="width: 56px; height: 56px; border-radius: 10px; border: 1px solid ${borderColor}; background-color: ${subtleBg};"></div>`
          }
        </td>
        <td colspan="3" valign="middle" style="padding: 12px 0; vertical-align: middle; min-width: 0;">
          ${singleLineTitleHtml}
          <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="width: 100%; border-collapse: collapse;">
            <tr>
              <td valign="middle" style="padding: 0 8px 0 0; vertical-align: middle;">
                ${metaLeftHtml || '&nbsp;'}
              </td>
              <td valign="middle" align="right" style="padding: 0; vertical-align: middle; white-space: nowrap; text-align: right;">
                <span style="color: ${textSecondary}; font-size: 12px; font-weight: 600; margin-right: 8px;">&times;${qty}</span>
                ${discountAmt > 0 ? `<span style="font-size: 11px; color: #ef4444; font-weight: 600; margin-right: 6px;">-${formatPrice(discountAmt, currencySymbol)}</span>` : ''}
                <span style="font-weight: 800; color: ${priceColor}; font-size: 14px;">${formatPrice(lineTotal, currencySymbol)}</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    `;
    })
    .join('');
}

export interface EmailProductPayload {
  id?: string;
  name?: string;
  slug?: string;
  stock?: number;
  price?: number;
  compare_price?: number;
  sku?: string | null;
  image_url?: string | null;
  image?: string | null;
  images?: Array<LooseImageObject | string> | null;
  variant?: LooseVariant | null;
}

export interface EmailVariableData {
  settings?: Partial<StoreSettings>;
  customer?: { name?: string; email?: string; phone?: string };
  user?: { name?: string; email?: string };
  order?: Record<string, unknown> & {
    id?: string;
    orderNumber?: string;
    order_number?: string;
    access_token?: string;
    accessToken?: string;
    createdAt?: string;
    created_at?: string;
    total?: number;
    subtotal?: number;
    discount_amount?: number;
    discountAmount?: number;
    shipping_amount?: number;
    shippingAmount?: number;
    status?: string;
    notes?: string;
    customerName?: string;
    customer_name?: string;
    customerPhone?: string;
    customer_phone?: string;
    customerEmail?: string;
    customer_email?: string;
    shipping_address?: Record<string, unknown> & {
      name?: string;
      street?: string;
      address?: string;
      city?: string;
      postalCode?: string;
      phone?: string;
      full?: string;
    };
    trackingNumber?: string;
    tracking_number?: string;
    courierName?: string;
    courier_name?: string;
    trackingUrl?: string;
    tracking_url?: string;
    estimatedDelivery?: string;
    cancelReason?: string;
    refundAmount?: number;
    items?: unknown[];
  };
  resetLink?: string;
  product?: EmailProductPayload;
  review?: { rating?: number; comment?: string; customerName?: string; variant_label?: string };
  contact?: { name?: string; subject?: string; message?: string };
  last_activity?: string;
  checkout_url?: string;
  postex_remarks?: string;
  order_id?: string;
  customer_name?: string;
  customer_email?: string;
  customer_phone?: string;
  tracking_number?: string;
  courier_name?: string;
  tracking_url?: string;
  order_total?: number;
  order_subtotal?: number;
  whatsapp_number?: string;
  whatsapp_url?: string;
  allowLocalLogoProxy?: boolean;
}

function buildFeaturedProductCardHtml(opts: {
  name: string;
  imageUrl: string;
  productUrl: string;
  priceText: string;
  stockText: string;
  showStockBadge: boolean;
  variantTagsHtml: string;
  theme: EmailThemeTokens;
}): string {
  const { name, imageUrl, productUrl, priceText, stockText, showStockBadge, variantTagsHtml, theme } = opts;
  return `
    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: ${theme.subtleBg}; border: 1.5px solid ${theme.borderColor}; border-radius: 12px; margin: 18px 0; overflow: hidden;">
      <tr>
        <td style="padding: 16px;">
          <table width="100%" border="0" cellspacing="0" cellpadding="0">
            <tr>
              ${
                imageUrl
                  ? `<td width="96" valign="top" style="width: 96px; padding-right: 14px;">
                      ${
                        productUrl
                          ? `<a href="${escapeEmailHtml(productUrl)}" target="_blank" style="display: block; text-decoration: none;"><img src="${escapeEmailHtml(imageUrl)}" alt="${escapeEmailHtml(name)}" width="88" height="88" style="width: 88px; height: 88px; object-fit: cover; border-radius: 10px; border: 1px solid ${theme.borderColor}; display: block; background-color: ${theme.surfaceBg};" /></a>`
                          : `<img src="${escapeEmailHtml(imageUrl)}" alt="${escapeEmailHtml(name)}" width="88" height="88" style="width: 88px; height: 88px; object-fit: cover; border-radius: 10px; border: 1px solid ${theme.borderColor}; display: block; background-color: ${theme.surfaceBg};" />`
                      }
                    </td>`
                  : ''
              }
              <td valign="middle" style="text-align: left; min-width: 0;">
                ${buildEmailSingleLineTitleHtml({
                  name,
                  url: productUrl,
                  color: theme.textPrimary,
                  fontSize: '14.5px',
                  fontWeight: '800',
                  marginBottom: '4px',
                })}
                ${variantTagsHtml ? `<div style="margin: 2px 0 6px 0;">${variantTagsHtml}</div>` : ''}
                ${
                  priceText
                    ? `<div style="font-size: 15px; font-weight: 800; color: ${theme.price}; margin: 4px 0;">${escapeEmailHtml(priceText)}</div>`
                    : ''
                }
                ${
                  showStockBadge
                    ? `<div style="margin-top: 6px;"><span style="display: inline-block; background-color: #fffbeb; border: 1px solid #fde68a; color: #b45309; font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 999px;">Remaining Quantity: ${escapeEmailHtml(stockText)} units</span></div>`
                    : ''
                }
                ${
                  productUrl
                    ? `<div style="margin-top: 8px;"><a href="${escapeEmailHtml(productUrl)}" target="_blank" style="color: ${theme.primary}; font-size: 12px; font-weight: 700; text-decoration: underline;">View Product Page &rarr;</a></div>`
                    : ''
                }
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  `;
}

export async function buildVariables(emailType: string, data: EmailVariableData): Promise<Record<string, string>> {
  let settings = data.settings;
  if (!settings || Object.keys(settings).length === 0) {
    try {
      const { getSettings } = await import('@/lib/services/settings');
      settings = await getSettings();
    } catch {
      settings = {};
    }
  }
  const currencySymbol = settings.currency_symbol || 'Rs.';

  const brandName = settings.store_name || process.env.NEXT_PUBLIC_BRAND_NAME || 'Your Store';
  const siteUrl = (await getSiteUrl({ store_url: typeof settings.store_url === 'string' ? settings.store_url : undefined })).replace(/\/+$/, '');
  const rawWa = settings.whatsapp_number || settings.floating_whatsapp_number || '';
  const cleanWa = cleanWhatsAppPhone(rawWa);

  const theme = resolveEmailTheme(settings);
  const logoUrl = resolveEmailLogoUrl(
    settings.logo_url,
    siteUrl,
    theme.surfaceBg,
    Boolean(data.allowLocalLogoProxy)
  );

  const order = data.order;

  const orderId = String(
    data.order_id ||
    order?.orderNumber ||
    order?.order_number ||
    order?.id ||
    ''
  ).trim();

  const orderAccessToken = String(order?.access_token || order?.accessToken || '').trim();
  const orderPageUrl = orderAccessToken && siteUrl ? `${siteUrl}/order/${orderAccessToken}` : '';

  const customerName = String(
    data.customer_name ||
    data.customer?.name ||
    order?.customerName ||
    order?.customer_name ||
    data.user?.name ||
    'Customer'
  ).trim();

  let resolvedCustomerPhone = String(
    data.customer_phone ||
    data.customer?.phone ||
    order?.customerPhone ||
    order?.customer_phone ||
    (order?.shipping_address as Record<string, unknown> | undefined)?.phone ||
    ''
  ).trim();

  if (!resolvedCustomerPhone && order?.notes && typeof order.notes === 'string') {
    const phoneMatch = order.notes.match(/Phone:\s*([0-9+\s-]+)/i);
    if (phoneMatch) {
      resolvedCustomerPhone = phoneMatch[1].trim();
    } else {
      const pkMatch = order.notes.match(/(?:03\d{2}|923\d{2}|\+923\d{2})\d{7}/);
      if (pkMatch) resolvedCustomerPhone = pkMatch[0];
    }
  }

  const customerEmail = String(
    data.customer_email ||
    data.customer?.email ||
    order?.customerEmail ||
    order?.customer_email ||
    data.user?.email ||
    ''
  ).trim();

  const trackingNumber = String(
    data.tracking_number ||
    order?.trackingNumber ||
    order?.tracking_number ||
    ''
  ).trim();

  const courierName = String(
    data.courier_name ||
    order?.courierName ||
    order?.courier_name ||
    'PostEx'
  ).trim();

  let trackingUrl = String(
    data.tracking_url ||
    order?.trackingUrl ||
    order?.tracking_url ||
    ''
  ).trim();

  if (!trackingUrl && trackingNumber) {
    if (courierName.toLowerCase().includes('postex') || !courierName) {
      trackingUrl = `https://postex.pk/tracking?cn=${encodeURIComponent(trackingNumber)}`;
    }
  }

  const rawTotal = data.order_total !== undefined ? data.order_total : order?.total;
  const numTotal = typeof rawTotal === 'number' ? rawTotal : parseFloat(String(rawTotal || 0)) || 0;
  const orderTotalFormatted = formatPrice(numTotal, currencySymbol);

  const rawSubtotal = data.order_subtotal !== undefined ? data.order_subtotal : (order?.subtotal !== undefined ? order?.subtotal : rawTotal);
  const numSubtotal = typeof rawSubtotal === 'number' ? rawSubtotal : parseFloat(String(rawSubtotal || 0)) || numTotal;
  const orderSubtotalFormatted = formatPrice(numSubtotal, currencySymbol);

  let whatsappUrl = '';
  if (cleanWa) {
    const customerToStoreMsg = orderId
      ? `Hello ${brandName}, I need assistance regarding my Order #${orderId}`
      : `Hello ${brandName}, I need assistance regarding my order`;
    whatsappUrl = `https://wa.me/${cleanWa}?text=${encodeURIComponent(customerToStoreMsg)}`;
  }

  const cleanCustomerPhone = cleanWhatsAppPhone(resolvedCustomerPhone);
  let customerWhatsappUrl = '';
  if (cleanCustomerPhone) {
    const compactTotal = `${currencySymbol.trim()}${Math.round(numTotal)}`;
    const baseMsg = orderId
      ? `Hello ${customerName}, we are contacting you regarding your ${brandName} ${orderId} for ${compactTotal}.`
      : `Hello ${customerName}, we are contacting you regarding your ${brandName} order.`;
    const fullAdminWaMsg = orderPageUrl ? `${baseMsg}\n${orderPageUrl}` : baseMsg;
    customerWhatsappUrl = `https://wa.me/${cleanCustomerPhone}?text=${encodeURIComponent(fullAdminWaMsg)}`;
  }

  const postexRemarks = String(data.postex_remarks || (typeof order?.notes === 'string' ? order.notes : '') || '').trim();

  const vars: Record<string, string> = {
    brand_name: brandName,
    site_url: siteUrl,
    customer_name: customerName,
    customer_email: customerEmail,
    customer_phone: resolvedCustomerPhone,
    customer_whatsapp_number: cleanCustomerPhone,
    customer_whatsapp_url: customerWhatsappUrl,
    contact_email: settings.header_top_bar_email || settings.smtp_email || '',
    currency: currencySymbol,
    current_year: new Date().getFullYear().toString(),
    order_id: orderId,
    order_url: orderPageUrl,
    order_total: orderTotalFormatted,
    order_subtotal: orderSubtotalFormatted,
    tracking_number: trackingNumber,
    tracking_url: trackingUrl,
    courier_name: courierName,
    whatsapp_number: cleanWa,
    whatsapp_url: whatsappUrl,
    store_whatsapp_number: cleanWa,
    store_whatsapp_url: whatsappUrl,
    postex_remarks: postexRemarks,
    // Full Theme Customizer variables
    theme_preset_id: theme.presetId,
    is_dark_theme: theme.isDark ? 'true' : 'false',
    color_scheme: theme.colorScheme,
    primary_color: theme.primary,
    secondary_color: theme.secondary,
    accent_color: theme.accent,
    price_color: theme.price,
    sale_color: theme.sale,
    page_bg_color: theme.pageBg,
    surface_bg_color: theme.surfaceBg,
    subtle_bg_color: theme.subtleBg,
    soft_accent_bg_color: theme.softAccentBg,
    border_color: theme.borderColor,
    header_top_bar_bg: theme.headerTopBarBg,
    header_top_bar_text: theme.headerTopBarText,
    text_primary_color: theme.textPrimary,
    text_heading_color: theme.textHeading,
    text_secondary_color: theme.textSecondary,
    button_bg_color: theme.buttonBg,
    button_text_color: theme.buttonText,
    button_radius: theme.buttonRadius,
    card_radius: theme.cardRadius,
    footer_bg_color: theme.footerBg,
    footer_text_color: theme.footerText,
    logo_url: logoUrl,
    store_logo: logoUrl,
    store_name: brandName,
    social_instagram: settings.social_instagram || '',
    social_facebook: settings.social_facebook || '',
    social_tiktok: settings.social_tiktok || '',
    support_email: settings.header_top_bar_email || settings.smtp_email || '',
  };

  if (order) {
    vars.order_date = (order.createdAt || order.created_at)
      ? new Date(String(order.createdAt || order.created_at)).toLocaleDateString()
      : new Date().toLocaleDateString();

    const discountAmount = Number(order.discount_amount || order.discountAmount || 0);
    vars.order_discount_fee = discountAmount > 0 ? `-${formatPrice(discountAmount, currencySymbol)}` : '';

    const shippingAmount = Number(order.shipping_amount || order.shippingAmount || 0);
    vars.order_shipping_fee = formatPrice(shippingAmount, currencySymbol);

    vars.order_status = String(order.status || '');
    vars.order_payment_method = 'Cash on Delivery';

    const address = (order.shipping_address as Record<string, unknown>) || data.customer || {};
    const addressName = customerName || (address.name as string) || 'Customer';
    let street = (address.street as string) || (address.address as string) || '';
    let city = (address.city as string) || '';
    let postalCode = (address.postalCode as string) || '';
    let phone = resolvedCustomerPhone || (address.phone as string) || '';

    if (order.notes && typeof order.notes === 'string') {
      const addressMatch = order.notes.match(/Address:\s*(.+)/i);
      const aptMatch = order.notes.match(/Apt\/Suite:\s*(.+)/i);
      const cityMatch = order.notes.match(/City:\s*(.+)/i);
      const postalMatch = order.notes.match(/Postal:\s*(.+)/i);
      const phoneMatch = order.notes.match(/Phone:\s*(.+)/i);
      const paymentMatch = order.notes.match(/Payment Method:\s*(.+)/i);

      if (addressMatch) {
        street = addressMatch[1].trim();
        if (aptMatch) {
          street += `, ${aptMatch[1].trim()}`;
        }
      }
      if (cityMatch) city = cityMatch[1].trim();
      if (postalMatch) postalCode = postalMatch[1].trim();
      if (phoneMatch) phone = phoneMatch[1].trim();
      if (paymentMatch) {
        const { formatPaymentMethodLabel } = await import('@/lib/utils/paymentMethodLabel');
        vars.order_payment_method = formatPaymentMethodLabel(paymentMatch[1].trim());
      }
    }

    vars['shipping_address.name'] = addressName;
    vars['shipping_address.phone'] = phone;
    vars['shipping_address.street'] = street;
    vars['shipping_address.city'] = city;
    vars['shipping_address.postal_code'] = postalCode;
    vars['shipping_address.full'] = (address.full as string) ||
      [addressName, street, city, postalCode, phone].filter(Boolean).join(', ');

    vars.estimated_delivery = String(order.estimatedDelivery || '3-5 working days');
    vars.cancel_reason = String(order.cancelReason || '');
    vars.refund_amount = order.refundAmount ? formatPrice(Number(order.refundAmount), currencySymbol) : '';

    // Pre-build smart review target URL if an order item has a product slug
    const firstOrderItem = Array.isArray(order.items) && order.items.length > 0 ? (order.items[0] as LooseOrderItem) : null;
    const firstSlug = firstOrderItem?.product?.slug || firstOrderItem?.slug || '';
    if (firstSlug && siteUrl) {
      vars.review_target_url = `${siteUrl}/product/${encodeURIComponent(firstSlug)}#reviews`;
    }
  }

  if (data.resetLink) {
    vars.reset_link = data.resetLink;
  }

  vars.admin_panel_url = `${vars.site_url}/admin`;

  if (data.product) {
    const p = data.product;
    const v = p.variant || null;
    const variantSummary = v
      ? [v.color, v.size, v.material, v.custom_value].filter(Boolean).join(' / ')
      : '';
    const baseName = (p.name || 'Product').trim();
    const displayName = variantSummary && !baseName.includes(`(${variantSummary})`)
      ? `${baseName} (${variantSummary})`
      : baseName;

    const rawProductImage = v?.image_url || v?.imageUrl || extractFirstProductImage(p);
    const productImage = toAbsoluteEmailUrl(rawProductImage, siteUrl);
    const productUrl = p.slug && siteUrl ? `${siteUrl}/product/${encodeURIComponent(p.slug)}` : (siteUrl || '');
    const stockVal = v?.stock !== undefined ? v.stock : (p.stock !== undefined ? p.stock : 0);
    const priceVal = v?.price !== undefined && v.price !== null ? v.price : p.price;
    const priceText = priceVal !== undefined && priceVal !== null ? formatPrice(Number(priceVal), currencySymbol) : '';
    const skuVal = (v?.sku || p.sku || '').trim();

    vars.product_name = displayName;
    vars.product_base_name = baseName;
    vars.product_variant = variantSummary;
    vars.product_sku = skuVal;
    vars.product_price = priceText;
    vars.product_stock = String(stockVal);
    vars.product_image = productImage;
    vars.product_url = productUrl;

    const variantTagsHtml = buildVariantTagsHtml(
      v,
      { sku: skuVal },
      theme.surfaceBg,
      theme.borderColor,
      theme.textSecondary
    );

    vars.product_card_html = buildFeaturedProductCardHtml({
      name: baseName,
      imageUrl: productImage,
      productUrl,
      priceText,
      stockText: String(stockVal),
      showStockBadge: emailType === 'admin_low_stock',
      variantTagsHtml,
      theme,
    });
  }

  if (data.review) {
    vars.review_rating = '★'.repeat(data.review.rating || 0) + '☆'.repeat(5 - (data.review.rating || 0));
    vars.review_text = data.review.comment || '';
    vars.review_author = data.review.customerName || '';
  }

  if (data.contact) {
    vars.contact_name = data.contact.name || '';
    vars.contact_subject = data.contact.subject || '';
    vars.contact_message = data.contact.message || '';
  }

  if (data.last_activity) {
    vars.last_activity = data.last_activity;
  }
  if (data.checkout_url) {
    vars.checkout_url = data.checkout_url;
  }
  if (data.postex_remarks) {
    vars.postex_remarks = data.postex_remarks;
  }

  return vars;
}

export function replaceVariables(text: string, variables: Record<string, string>): string {
  if (!text) return '';
  return text.replace(/\{\{([a-zA-Z0-9_\.]+)\}\}/g, (match, key) => {
    const value = key.split('.').reduce((obj: unknown, k: string) => {
      if (obj && typeof obj === 'object') {
        return (obj as Record<string, unknown>)[k];
      }
      return undefined;
    }, variables as unknown);
    if (value !== undefined) {
      return String(value);
    }
    const flatValue = variables[key];
    if (flatValue !== undefined) {
      return String(flatValue);
    }
    return match;
  });
}
