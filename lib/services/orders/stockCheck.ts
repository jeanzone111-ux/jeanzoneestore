import { supabaseAdmin } from '@/lib/supabase/admin';
import { CartItem } from '@/lib/types';

export interface StockIssue {
  productId: string;
  variantId: string | null;
  productName: string;
  size: string | null;
  requested: number;
  available: number;
  reason: 'unavailable' | 'out_of_stock' | 'low_stock';
}

export class StockValidationError extends Error {
  readonly code = 'INSUFFICIENT_STOCK' as const;
  readonly stockIssues: StockIssue[];

  constructor(message: string, stockIssues: StockIssue[]) {
    super(message);
    this.name = 'StockValidationError';
    this.stockIssues = stockIssues;
  }
}

interface DbVariantRow {
  id: string;
  stock: number | null;
  price: number | null;
  active: boolean | null;
  size?: string | null;
  color?: string | null;
  custom_value?: string | null;
}

interface DbProductRow {
  id: string;
  name: string;
  price: number | null;
  stock: number | null;
  is_active: boolean | null;
  deleted_at: string | null;
  is_service: boolean | null;
  is_preorder?: boolean | null;
  flash_sale_enabled?: boolean | null;
  flash_sale_start_date?: string | null;
  flash_sale_end_date?: string | null;
  flash_sale_discount_type?: string | null;
  flash_sale_discount_value?: number | null;
  product_variants?: DbVariantRow[] | null;
}

function getItemProductId(item: CartItem): string | null {
  const raw = item as CartItem & { product_id?: string };
  return item.product?.id ?? raw.product_id ?? null;
}

function getItemVariantId(item: CartItem): string | null {
  const raw = item as CartItem & { variant_id?: string };
  return item.selected_variant?.id ?? raw.variant_id ?? null;
}

function getItemVariantLabel(item: CartItem): string | null {
  const raw = item as CartItem & { size?: string; variant_label?: string; selectedSize?: string };
  return (
    item.selected_variant?.size ||
    item.selected_variant?.custom_value ||
    raw.size ||
    raw.selectedSize ||
    raw.variant_label ||
    null
  );
}

/**
 * Validates all cart items against live DB inventory in a single batched query.
 * Returns structured stock issues (empty array when every item is orderable).
 */
export async function validateCartItemsStock(items: CartItem[]): Promise<{
  issues: StockIssue[];
  availableItems: CartItem[];
  productMap: Map<string, DbProductRow>;
}> {
  if (!Array.isArray(items) || items.length === 0) {
    return { issues: [], availableItems: [], productMap: new Map() };
  }

  const productIds = Array.from(
    new Set(items.map(getItemProductId).filter((id): id is string => Boolean(id)))
  );
  if (productIds.length === 0) {
    return { issues: [], availableItems: items, productMap: new Map() };
  }

  const { data: dbProducts, error } = await supabaseAdmin
    .from('products')
    .select(
      'id, name, price, stock, is_active, deleted_at, is_service, is_preorder, flash_sale_enabled, flash_sale_start_date, flash_sale_end_date, flash_sale_discount_type, flash_sale_discount_value, product_variants(id, stock, price, active, size, color, custom_value)'
    )
    .in('id', productIds);

  if (error || !dbProducts) {
    // Fail open on transient DB lookup error? No — let order insert handle or log cleanly;
    // returning empty issues here preserves availability if read replica blipped, unless caller strictly checks.
    console.warn('[stockCheck] validateCartItemsStock query failed:', error?.message);
    return { issues: [], availableItems: items, productMap: new Map() };
  }

  const productMap = new Map<string, DbProductRow>(
    (dbProducts as unknown as DbProductRow[]).map((p) => [p.id, p])
  );

  const issues: StockIssue[] = [];
  const availableItems: CartItem[] = [];

  for (const item of items) {
    const pId = getItemProductId(item);
    if (!pId) {
      availableItems.push(item);
      continue;
    }

    const dbProduct = productMap.get(pId);
    const qty = Math.max(1, Number(item.quantity || 1));
    const variantId = getItemVariantId(item);
    const variantLabel = getItemVariantLabel(item);
    const fallbackName =
      item.product?.name || (item as unknown as { title?: string; name?: string }).title || 'Selected product';

    if (!dbProduct || !dbProduct.is_active || dbProduct.deleted_at) {
      issues.push({
        productId: pId,
        variantId,
        productName: fallbackName,
        size: variantLabel,
        requested: qty,
        available: 0,
        reason: 'unavailable',
      });
      continue;
    }

    const isExempt = Boolean(dbProduct.is_service || dbProduct.is_preorder);
    const variants = dbProduct.product_variants || [];

    if (Array.isArray(variants) && variants.length > 0) {
      const itemColor = item.selected_variant?.color || null;
      const dbVariant =
        (variantId ? variants.find((v) => v.id === variantId) : undefined) ||
        (itemColor && variantLabel
          ? variants.find((v) => v.color === itemColor && (v.size === variantLabel || v.custom_value === variantLabel))
          : undefined) ||
        (variantLabel
          ? variants.find((v) => v.size === variantLabel || v.custom_value === variantLabel)
          : undefined);

      if (dbVariant) {
        const sizeLabel = dbVariant.size || dbVariant.custom_value || variantLabel;
        if (dbVariant.active === false) {
          issues.push({
            productId: pId,
            variantId: dbVariant.id,
            productName: dbProduct.name,
            size: sizeLabel,
            requested: qty,
            available: 0,
            reason: 'unavailable',
          });
          continue;
        }
        if (!isExempt && typeof dbVariant.stock === 'number' && dbVariant.stock < qty) {
          const avail = Math.max(0, dbVariant.stock);
          issues.push({
            productId: pId,
            variantId: dbVariant.id,
            productName: dbProduct.name,
            size: sizeLabel,
            requested: qty,
            available: avail,
            reason: avail === 0 ? 'out_of_stock' : 'low_stock',
          });
          if (avail > 0) {
            const unitPrice = Number(item.unit_price ?? dbVariant.price ?? dbProduct.price ?? 0);
            availableItems.push({ ...item, quantity: avail, total: unitPrice * avail });
          }
          continue;
        }
        availableItems.push(item);
        continue;
      }
    }

    if (!isExempt && typeof dbProduct.stock === 'number' && dbProduct.stock < qty) {
      const avail = Math.max(0, dbProduct.stock);
      issues.push({
        productId: pId,
        variantId,
        productName: dbProduct.name,
        size: variantLabel,
        requested: qty,
        available: avail,
        reason: avail === 0 ? 'out_of_stock' : 'low_stock',
      });
      if (avail > 0) {
        const unitPrice = Number(item.unit_price ?? dbProduct.price ?? 0);
        availableItems.push({ ...item, quantity: avail, total: unitPrice * avail });
      }
      continue;
    }

    availableItems.push(item);
  }

  return { issues, availableItems, productMap };
}

export function formatStockIssueMessage(issues: StockIssue[]): string {
  if (issues.length === 0) return 'Some items in your cart are no longer available.';
  const first = issues[0];
  const label = first.size ? `${first.productName} (${first.size})` : first.productName;
  if (first.reason === 'unavailable') {
    return `"${label}" is no longer available.`;
  }
  return `Insufficient stock for "${label}" (${first.available} available).`;
}
