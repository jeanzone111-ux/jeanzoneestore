'use server';

import { supabaseAdmin } from '@/lib/supabase/admin';
import { Order, FailedOrderAttempt } from '@/lib/types';
import { pktStartISO, pktEndISO } from '@/lib/utils/dateFilters';
import { mapOrder, OrderRow } from './types';

export const getOrdersForLog = async (options?: {
  timeRange?: string;
  limit?: number;
  tab?: string;
}): Promise<{ orders: Order[]; totalCount: number; timeRange: string }> => {
  const timeRange =
    options?.timeRange && ['today', 'yesterday', 'tomorrow', 'last7', 'last30', 'all'].includes(options.timeRange)
      ? options.timeRange
      : 'today';
  const limit = options?.limit ?? 50;
  const isPosTab = options?.tab === 'pos';

  try {
    let query = supabaseAdmin
      .from('orders')
      .select('*', { count: 'exact' })
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    // POS-synced bills only ever appear under the dedicated POS tab; online tabs
    // (All/Unfulfilled/Fulfilled/etc.) exclude them.
    query = isPosTab ? query.eq('channel', 'pos') : query.neq('channel', 'pos');

    const now = Date.now();
    const DAY = 86_400_000;
    if (timeRange === 'today') {
      query = query.gte('created_at', pktStartISO(now)).lte('created_at', pktEndISO(now));
    } else if (timeRange === 'yesterday') {
      query = query.gte('created_at', pktStartISO(now - DAY)).lte('created_at', pktEndISO(now - DAY));
    } else if (timeRange === 'tomorrow') {
      query = query.gte('created_at', pktStartISO(now + DAY)).lte('created_at', pktEndISO(now + DAY));
    } else if (timeRange === 'last7') {
      query = query.gte('created_at', pktStartISO(now - 7 * DAY)).lte('created_at', pktEndISO(now));
    } else if (timeRange === 'last30') {
      query = query.gte('created_at', pktStartISO(now - 30 * DAY)).lte('created_at', pktEndISO(now));
    }

    const { data, error, count } = await query.range(0, limit - 1);
    if (error) throw error;

    const orders = (data ?? [])
      .filter((r) => !r.deleted_at && r.status !== 'trash' && r.status !== 'deleted')
      .map(mapOrder);

    return { orders, totalCount: count ?? orders.length, timeRange };
  } catch (error) {
    console.error('[orders] getOrdersForLog failed:', error);
    return { orders: [], totalCount: 0, timeRange };
  }
};

export const getOrders = async (): Promise<Order[]> => {
  try {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(500);

    if (error) throw error;
    return (data ?? [])
      .filter((r) => !r.deleted_at && r.status !== 'trash' && r.status !== 'deleted')
      .map(mapOrder);
  } catch (error) {
    console.error('[orders] getOrders failed:', error);
    return [];
  }
};

export const getFailedOrderAttempts = async (limit = 50): Promise<FailedOrderAttempt[]> => {
  try {
    const { data, error } = await supabaseAdmin
      .from('failed_order_attempts')
      .select('*')
      .is('recovered_at', null)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.warn('[orders] getFailedOrderAttempts warn:', error.message);
      return [];
    }
    return (data ?? []) as FailedOrderAttempt[];
  } catch (err) {
    console.error('[orders] getFailedOrderAttempts error:', err);
    return [];
  }
};

export const getOrdersByCustomerId = async (customerId: string): Promise<Order[]> => {
  try {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('customer_id', customerId)
      .is('deleted_at', null)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data ?? [])
      .filter((r) => !r.deleted_at && r.status !== 'trash' && r.status !== 'deleted')
      .map(mapOrder);
  } catch (error) {
    console.error('[orders] getOrdersByCustomerId failed:', error);
    throw error;
  }
};

/** Lightweight count of a customer's non-deleted orders (for the order-detail customer card). */
export const getCustomerOrderCount = async (customerId: string): Promise<number> => {
  try {
    const { count, error } = await supabaseAdmin
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('customer_id', customerId)
      .is('deleted_at', null);
    if (error) throw error;
    return count ?? 0;
  } catch (error) {
    console.error('[orders] getCustomerOrderCount failed:', error);
    return 0;
  }
};

export const getDeletedOrders = async (): Promise<Order[]> => {
  try {
    const supabase = supabaseAdmin;
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .not('deleted_at', 'is', null)
      .order('deleted_at', { ascending: false });

    if (error) throw error;
    return ((data as OrderRow[]) ?? []).map(mapOrder);
  } catch (error) {
    console.error('[orders] getDeletedOrders failed:', error);
    return [];
  }
};

export const getOrderById = async (id: string): Promise<Order | null> => {
  try {
    const { data, error } = await supabaseAdmin
      .from('orders')
      .select('*')
      .eq('id', id)
      .single();

    if (error) throw error;
    if (!data) return null;

    // Single source of truth — use the shared mapper (avoids field drift).
    return mapOrder(data as OrderRow);
  } catch (error) {
    console.error('[orders] getOrderById failed:', error);
    return null;
  }
};
