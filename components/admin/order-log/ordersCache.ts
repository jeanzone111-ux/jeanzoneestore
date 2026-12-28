import { Order } from '@/lib/types';

// ─── Dual-Layer Orders Cache (Memory + sessionStorage, 3-Minute TTL + SWR) ────
// Caches orders by filter/tab/page so switching tabs/date ranges, reloading, or
// returning from Order Detail renders in 0ms without skeleton flash.
// Cleared immediately on any mutation or realtime order event.

const ORDERS_CACHE_TTL = 3 * 60 * 1000; // 3 minutes max retention for 0ms SWR paint
const ORDERS_SWR_FRESH_MS = 0; // Always revalidate silently in background so status/trash is never stale
const SESSION_STORAGE_KEY = 'admin_orders_swr_cache_v1';
const DIRTY_STORAGE_KEY = 'admin_orders_swr_dirty_v1';
const MAX_PERSISTED_KEYS = 8;
let ordersCacheDirty = false;

export interface OrdersCacheEntry {
  orders: Order[];
  count: number;
  ts: number;
}

const ordersCache = new Map<string, OrdersCacheEntry>();

function readPersistedMap(): Record<string, OrdersCacheEntry> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, OrdersCacheEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writePersistedMap(mapObj: Record<string, OrdersCacheEntry>): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(mapObj)
      .filter(([, entry]) => Date.now() - entry.ts <= ORDERS_CACHE_TTL)
      .sort((a, b) => b[1].ts - a[1].ts)
      .slice(0, MAX_PERSISTED_KEYS);
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function buildOrdersCacheKey(
  filter: string,
  startDate: string | undefined,
  endDate: string | undefined,
  page: number,
  rpp: number,
  tab: string,
  stFilter: string
): string {
  return `${filter}|${startDate ?? ''}|${endDate ?? ''}|${page}|${rpp}|${tab}|${stFilter}`;
}

export function getCachedOrders(key: string): (OrdersCacheEntry & { isStale: boolean }) | null {
  let entry = ordersCache.get(key);
  if (!entry) {
    const persisted = readPersistedMap();
    if (persisted[key]) {
      entry = persisted[key];
      ordersCache.set(key, entry);
    }
  }
  if (!entry) return null;
  const age = Date.now() - entry.ts;
  if (age > ORDERS_CACHE_TTL) {
    ordersCache.delete(key);
    return null;
  }
  return { ...entry, isStale: age > ORDERS_SWR_FRESH_MS };
}

export function setCachedOrders(key: string, orders: Order[], count: number): void {
  const entry: OrdersCacheEntry = { orders, count, ts: Date.now() };
  ordersCache.set(key, entry);
  const persisted = readPersistedMap();
  persisted[key] = entry;
  writePersistedMap(persisted);
}

export function invalidateOrdersCache(): void {
  ordersCache.clear();
  ordersCacheDirty = true;
  if (typeof window !== 'undefined') {
    try {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
      sessionStorage.setItem(DIRTY_STORAGE_KEY, '1');
    } catch {}
  }
}

export function consumeOrdersCacheDirty(): boolean {
  let dirty = ordersCacheDirty;
  ordersCacheDirty = false;
  if (typeof window !== 'undefined') {
    try {
      if (sessionStorage.getItem(DIRTY_STORAGE_KEY) === '1') {
        dirty = true;
        sessionStorage.removeItem(DIRTY_STORAGE_KEY);
      }
    } catch {}
  }
  return dirty;
}

/**
 * Save the currently visible (filtered) orders list for Order Detail Prev/Next.
 * SSOT used by Orders Log state sync and row click so the detail view always
 * navigates strictly inside the active filtered list.
 *
 * If the full order objects exceed the sessionStorage quota, fall back to
 * IDs-only (detail prefetches missing order bodies via API) instead of leaving
 * a stale previous (possibly unfiltered) list behind.
 */
export function saveActiveOrdersCache(orders: Order[]): void {
  if (typeof window === 'undefined' || !orders || orders.length === 0) return;
  const orderIds = orders.map((o) => o.id);
  const ordersMap: Record<string, Order> = {};
  orders.slice(0, 100).forEach((o) => {
    ordersMap[o.id] = o;
  });
  try {
    sessionStorage.setItem(
      'admin_active_orders_cache',
      JSON.stringify({ orderIds, orders: ordersMap, timestamp: Date.now() })
    );
  } catch {
    try {
      sessionStorage.setItem(
        'admin_active_orders_cache',
        JSON.stringify({ orderIds, orders: {}, timestamp: Date.now() })
      );
    } catch {
      try {
        sessionStorage.removeItem('admin_active_orders_cache');
      } catch {}
    }
  }
}
