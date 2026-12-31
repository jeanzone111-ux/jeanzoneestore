import { Order, Product } from '@/lib/types';
import { compareSizeLabels } from '@/lib/utils/sortVariantSizes';

export interface ReportingProductGroup {
  id: string;
  name: string;
  color: string;
  product_ids: string[];
  sort_order: number;
}

export interface ProductOrderLine {
  orderId: string;
  orderNumber: string;
  trackingNumber: string;
  customerName: string;
  customerPhone: string;
  createdAt: string;
  status: Order['status'];
  paymentStatus: string;
  channel: string;
  variantLabel: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  orderTotal: number;
}

export interface AggregatedProductSales {
  key: string;
  productId: string | null;
  name: string;
  slug: string;
  sku: string;
  photo: string;
  livePrice: number;
  liveStock: number | null;
  categoryName: string;
  totalQty: number;
  totalRevenue: number;
  parcelCount: number;
  variants: Array<{ label: string; qty: number }>;
  entries: ProductOrderLine[];
}

export type ProductGroupMode = 'all' | 'category' | 'price' | 'custom';
export type ProductChannelFilter = 'all' | 'online' | 'pos';

export interface ProductSalesBucket {
  id: string;
  label: string;
  color: string;
  products: AggregatedProductSales[];
  totalQty: number;
  totalRevenue: number;
  parcelCount: number;
}

export function getPriceTierLabel(price: number, currencySymbol: string): { id: string; label: string; sortKey: number } {
  const p = Math.round(price || 0);
  if (p <= 0) return { id: 'price:0', label: 'Unpriced', sortKey: 0 };
  // Group very close retail price points cleanly (e.g. 1249/1250 -> 1,250; 1849/1850 -> 1,850)
  const rounded = Math.round(p / 50) * 50;
  return {
    id: `price:${rounded}`,
    label: `${currencySymbol} ${rounded.toLocaleString('en-US')}`,
    sortKey: rounded,
  };
}

export function aggregateProductSales(
  orders: Order[],
  products: Product[],
  channelFilter: ProductChannelFilter
): AggregatedProductSales[] {
  const prodById = new Map<string, Product>();
  const prodByName = new Map<string, Product>();
  for (const p of products) {
    prodById.set(p.id, p);
    prodByName.set(p.name.trim().toLowerCase(), p);
  }

  const map = new Map<
    string,
    {
      key: string;
      productId: string | null;
      name: string;
      slug: string;
      sku: string;
      photo: string;
      livePrice: number;
      liveStock: number | null;
      categoryName: string;
      totalQty: number;
      totalRevenue: number;
      parcelSet: Set<string>;
      variantCounts: Map<string, number>;
      entries: ProductOrderLine[];
    }
  >();

  for (const o of orders) {
    if (o.deleted_at || (o.status as string) === 'trash' || (o.status as string) === 'deleted') continue;
    const ch = o.channel === 'pos' ? 'pos' : 'online';
    if (channelFilter !== 'all' && ch !== channelFilter) continue;

    for (const item of o.items || []) {
      const qty = Math.max(1, Number(item.quantity || 1));
      const unitPrice = Number(item.unit_price ?? item.product?.price ?? 0);
      const lineTotal = Number(item.total ?? unitPrice * qty);
      const rawName = String(item.product?.name || 'Unknown Product').trim();
      const isCustomItem = Boolean(item.product?.id?.startsWith('custom-'));
      const catalogProd = isCustomItem
        ? undefined
        : (item.product?.id ? prodById.get(item.product.id) : undefined) ||
          prodByName.get(rawName.toLowerCase());

      // Group custom items cleanly by normalized name so repeat custom articles aggregate together in Reporting
      const key = isCustomItem
        ? `custom:${rawName.toLowerCase()}`
        : catalogProd
        ? `id:${catalogProd.id}`
        : item.product?.id
        ? `id:${item.product.id}`
        : `name:${rawName.toLowerCase()}`;
      const primaryImg =
        item.selected_variant?.image_url ||
        catalogProd?.images?.find((i) => i.is_primary)?.url ||
        catalogProd?.images?.[0]?.url ||
        item.product?.images?.[0]?.url ||
        '';

      const liveStock = catalogProd
        ? catalogProd.variants?.length
          ? catalogProd.variants.reduce((s, v) => s + (v.stock || 0), 0)
          : catalogProd.stock ?? 0
        : null;

      const categoryName = isCustomItem
        ? 'Custom Items'
        : catalogProd?.category?.name ||
          catalogProd?.product_categories?.[0]?.category?.name ||
          'Uncategorized';

      const v = item.selected_variant;
      const variantParts = [v?.size || v?.custom_value, v?.color].filter(Boolean);
      const variantLabel = variantParts.length > 0 ? variantParts.join(' / ') : 'Standard';

      if (!map.has(key)) {
        map.set(key, {
          key,
          productId: catalogProd?.id ?? item.product?.id ?? null,
          name: catalogProd?.name || rawName,
          slug: catalogProd?.slug || item.product?.slug || '',
          sku: catalogProd?.sku || item.product?.sku || '',
          photo: primaryImg,
          livePrice: Number(catalogProd?.price ?? unitPrice),
          liveStock,
          categoryName,
          totalQty: 0,
          totalRevenue: 0,
          parcelSet: new Set<string>(),
          variantCounts: new Map<string, number>(),
          entries: [],
        });
      }

      const agg = map.get(key)!;
      if (!agg.photo && primaryImg) agg.photo = primaryImg;
      agg.totalQty += qty;
      agg.totalRevenue += lineTotal;
      agg.parcelSet.add(o.id);
      agg.variantCounts.set(variantLabel, (agg.variantCounts.get(variantLabel) || 0) + qty);
      agg.entries.push({
        orderId: o.id,
        orderNumber: String(o.order_number || o.id.slice(0, 8)),
        trackingNumber: o.tracking_number || '',
        customerName: o.customer_name || 'Guest',
        customerPhone: o.customer_phone || '',
        createdAt: o.created_at,
        status: o.status,
        paymentStatus: o.payment_status || 'unpaid',
        channel: ch,
        variantLabel,
        qty,
        unitPrice,
        lineTotal,
        orderTotal: Number(o.total || 0),
      });
    }
  }

  return Array.from(map.values())
    .map((a) => ({
      key: a.key,
      productId: a.productId,
      name: a.name,
      slug: a.slug,
      sku: a.sku,
      photo: a.photo,
      livePrice: a.livePrice,
      liveStock: a.liveStock,
      categoryName: a.categoryName,
      totalQty: a.totalQty,
      totalRevenue: a.totalRevenue,
      parcelCount: a.parcelSet.size,
      variants: Array.from(a.variantCounts.entries())
        .sort((x, y) => compareSizeLabels(x[0], y[0]))
        .map(([label, qty]) => ({ label, qty })),
      entries: a.entries.sort((x, y) => new Date(y.createdAt).getTime() - new Date(x.createdAt).getTime()),
    }))
    .sort((a, b) => b.totalQty - a.totalQty || b.totalRevenue - a.totalRevenue);
}

const BUCKET_PALETTE = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#f97316'];

export function buildProductBuckets(
  items: AggregatedProductSales[],
  mode: ProductGroupMode,
  customGroups: ReportingProductGroup[],
  currencySymbol: string
): ProductSalesBucket[] {
  const summarize = (id: string, label: string, color: string, list: AggregatedProductSales[]): ProductSalesBucket => {
    const pSet = new Set<string>();
    let totalQty = 0;
    let totalRevenue = 0;
    for (const p of list) {
      totalQty += p.totalQty;
      totalRevenue += p.totalRevenue;
      for (const e of p.entries) pSet.add(e.orderId);
    }
    return { id, label, color, products: list, totalQty, totalRevenue, parcelCount: pSet.size };
  };

  if (mode === 'all') {
    return items.length > 0 ? [summarize('all', 'All Sold Products', '#4f46e5', items)] : [];
  }

  if (mode === 'category') {
    const map = new Map<string, AggregatedProductSales[]>();
    for (const p of items) {
      const cat = p.categoryName || 'Uncategorized';
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(p);
    }
    return Array.from(map.entries())
      .map(([cat, list], idx) => summarize(`cat:${cat}`, cat, BUCKET_PALETTE[idx % BUCKET_PALETTE.length], list))
      .sort((a, b) => b.totalQty - a.totalQty);
  }

  if (mode === 'price') {
    const map = new Map<string, { label: string; sortKey: number; list: AggregatedProductSales[] }>();
    for (const p of items) {
      const tier = getPriceTierLabel(p.livePrice, currencySymbol);
      if (!map.has(tier.id)) map.set(tier.id, { label: tier.label, sortKey: tier.sortKey, list: [] });
      map.get(tier.id)!.list.push(p);
    }
    return Array.from(map.entries())
      .sort((a, b) => a[1].sortKey - b[1].sortKey)
      .map(([id, g], idx) => summarize(id, g.label, BUCKET_PALETTE[idx % BUCKET_PALETTE.length], g.list));
  }

  // Custom DB Groups mode
  const assignedKeys = new Set<string>();
  const buckets: ProductSalesBucket[] = [];
  for (const grp of customGroups) {
    const idSet = new Set(grp.product_ids || []);
    const matched = items.filter((p) => p.productId && idSet.has(p.productId));
    matched.forEach((p) => assignedKeys.add(p.key));
    if (matched.length > 0) {
      buckets.push(summarize(`grp:${grp.id}`, grp.name, grp.color || '#6366f1', matched));
    }
  }
  const ungrouped = items.filter((p) => !assignedKeys.has(p.key));
  if (ungrouped.length > 0) {
    buckets.push(summarize('grp:ungrouped', 'Other / Ungrouped Products', '#64748b', ungrouped));
  }
  return buckets;
}

export function exportProductSalesCsv(buckets: ProductSalesBucket[], filename: string) {
  const headers = [
    'Group',
    'Product Name',
    'SKU',
    'Category',
    'Order #',
    'CN / Tracking',
    'Customer',
    'Phone',
    'Date',
    'Order Status',
    'Channel',
    'Variant / Size',
    'Qty',
    'Unit Price',
    'Line Total',
    'Order Total',
  ];
  const csvEsc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [headers.join(',')];
  for (const b of buckets) {
    for (const p of b.products) {
      for (const e of p.entries) {
        rows.push(
          [
            b.label,
            p.name,
            p.sku,
            p.categoryName,
            e.orderNumber,
            e.trackingNumber,
            e.customerName,
            e.customerPhone,
            new Date(e.createdAt).toLocaleString('en-GB'),
            e.status,
            e.channel,
            e.variantLabel,
            e.qty,
            e.unitPrice,
            e.lineTotal,
            e.orderTotal,
          ]
            .map(csvEsc)
            .join(',')
        );
      }
    }
  }
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
