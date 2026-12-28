import { Order, CartItem, StatusLogItem } from '@/lib/types';

// Fool-proof read-normalizers (RULE D13): existing orders.items / orders.status_logs JSONB
// may hold legacy camelCase keys. Convert to snake_case ON READ so historical orders never
// break and no data is lost. Once a DB backfill migration runs, these become no-ops.
export function normalizeCartItems(raw: unknown): CartItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const i = item as Record<string, unknown>;
    const rawV = (i.selected_variant ?? i.selectedVariant ?? i.variant) as Record<string, unknown> | undefined;
    const selected_variant = rawV && typeof rawV === 'object' ? {
      ...rawV,
      custom_value: rawV.custom_value ?? rawV.customValue,
      custom_option: rawV.custom_option ?? rawV.customOption,
      color_hex: rawV.color_hex ?? rawV.colorHex,
      compare_price: rawV.compare_price ?? rawV.comparePrice,
      image_url: rawV.image_url ?? rawV.imageUrl,
      sort_order: rawV.sort_order ?? rawV.sortOrder,
      inventory_threshold: rawV.inventory_threshold ?? rawV.inventoryThreshold,
      product_id: rawV.product_id ?? rawV.productId,
    } : undefined;

    return {
      ...i,
      selected_variant,
      selected_modifiers: (i.selected_modifiers ?? i.selectedModifiers ?? []) as CartItem['selected_modifiers'],
      unit_price: i.unit_price ?? i.unitPrice,
      total: i.total,
      discount_amount: i.discount_amount ?? i.discountAmount,
      discount_type: i.discount_type ?? i.discountType,
      discount_value: i.discount_value ?? i.discountValue,
      added_later: i.added_later ?? i.addedLater,
    };
  }) as CartItem[];
}

export function normalizeStatusLogs(raw: unknown): StatusLogItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((log) => {
    const l = log as Record<string, unknown>;
    return {
      ...l,
      created_at: l.created_at ?? l.createdAt,
    };
  }) as StatusLogItem[];
}

export interface OrderRow {
  id: string;
  order_number: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_email?: string | null;
  customer_id?: string | null;
  items?: unknown;
  subtotal?: string | number | null;
  total?: string | number | null;
  discount_amount?: string | number | null;
  shipping_amount?: string | number | null;
  shipping_method_name?: string | null;
  discount_code?: string | null;
  coupon_id?: string | null;
  coupon_discount_amount?: string | number | null;
  volume_discount_amount?: string | number | null;
  status: string;
  payment_status?: string | null;
  fulfillment_status?: string | null;
  tags?: string[] | null;
  notes?: string | null;
  staff_notes?: string | null;
  status_logs?: unknown;
  review_email_pending?: boolean | null;
  delivered_at?: string | null;
  tracking_number?: string | null;
  courier_name?: string | null;
  tracking_url?: string | null;
  cancel_reason?: string | null;
  refund_amount?: string | number | null;
  channel?: string | null;
  pos_sale_id?: string | null;
  pos_invoice_number?: string | null;
  stock_deducted_at?: string | null;
  access_token?: string | null;
  deleted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export const mapOrder = (row: OrderRow): Order => ({
  id: row.id,
  order_number: row.order_number,
  customer_name: row.customer_name || undefined,
  customer_phone: row.customer_phone || undefined,
  customer_email: row.customer_email || undefined,
  customer_id: row.customer_id || undefined,
  items: normalizeCartItems(row.items),
  subtotal: row.subtotal ? parseFloat(row.subtotal.toString()) : 0,
  total: row.total ? parseFloat(row.total.toString()) : 0,
  discount_amount: row.discount_amount ? parseFloat(row.discount_amount.toString()) : 0,
  shipping_amount: row.shipping_amount ? parseFloat(row.shipping_amount.toString()) : 0,
  shipping_method_name: row.shipping_method_name || undefined,
  discount_code: row.discount_code || undefined,
  coupon_id: row.coupon_id || undefined,
  coupon_discount_amount: row.coupon_discount_amount ? parseFloat(row.coupon_discount_amount.toString()) : 0,
  volume_discount_amount: row.volume_discount_amount ? parseFloat(row.volume_discount_amount.toString()) : 0,
  status: row.status as Order['status'],
  payment_status: (row.payment_status as Order['payment_status']) || 'unpaid',
  fulfillment_status: (row.fulfillment_status as Order['fulfillment_status']) || 'unfulfilled',
  tags: row.tags || [],
  notes: row.notes || undefined,
  staff_notes: row.staff_notes || undefined,
  status_logs: normalizeStatusLogs(row.status_logs),
  review_email_pending: row.review_email_pending ?? false,
  delivered_at: row.delivered_at || undefined,
  tracking_number: row.tracking_number || undefined,
  courier_name: row.courier_name || undefined,
  tracking_url: row.tracking_url || undefined,
  cancel_reason: row.cancel_reason || undefined,
  refund_amount: row.refund_amount ? parseFloat(row.refund_amount.toString()) : undefined,
  channel: row.channel || 'online',
  pos_sale_id: row.pos_sale_id || null,
  pos_invoice_number: row.pos_invoice_number || null,
  stock_deducted_at: row.stock_deducted_at || null,
  access_token: row.access_token || undefined,
  deleted_at: row.deleted_at || undefined,
  created_at: row.created_at,
  updated_at: row.updated_at
});

/**
 * Strip heavy catalog-only fields (description, product_categories, variants, size_guide, etc.)
 * from CartItem.product before persisting into orders.items JSONB. Keeps order rows ~10x-20x
 * smaller so Orders Log, Dashboard, and Reporting queries never hit Postgres statement timeouts.
 */
export function slimOrderItemsForStorage(items: CartItem[]): CartItem[] {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    const p = item.product;
    if (!p || typeof p !== 'object') return item;
    const primaryImg = p.images?.find((img) => img.is_primary) || p.images?.[0];
    const slimProduct = {
      id: p.id,
      name: p.name,
      slug: p.slug,
      price: p.price,
      compare_price: p.compare_price,
      cost: p.cost,
      sku: p.sku,
      category_id: p.category_id,
      stock: p.stock,
      has_variants: p.has_variants,
      is_service: p.is_service,
      is_featured: p.is_featured,
      is_active: p.is_active,
      enable_swatches: p.enable_swatches,
      show_swatches_on_archive: p.show_swatches_on_archive,
      tags: [],
      images: primaryImg
        ? [{
            id: primaryImg.id,
            product_id: primaryImg.product_id ?? p.id,
            url: primaryImg.url,
            sort_order: primaryImg.sort_order ?? 0,
            is_primary: Boolean(primaryImg.is_primary),
            created_at: primaryImg.created_at ?? '',
          }]
        : [],
      variants: [],
      modifiers: [],
      created_at: p.created_at ?? '',
      updated_at: p.updated_at ?? '',
    };
    return {
      ...item,
      product: slimProduct,
    };
  });
}
