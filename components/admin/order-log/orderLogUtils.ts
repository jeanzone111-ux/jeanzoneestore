import { Order, CartItem, StatusLogItem } from '@/lib/types';
import { extractPaymentMethodFromNotes, isPrepaidPaymentMethod } from '@/lib/utils/paymentMethodLabel';

export interface OrderRow {
  id: string;
  order_number: string;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_id?: string | null;
  items?: CartItem[] | null;
  subtotal?: number | string | null;
  total?: number | string | null;
  shipping_amount?: number | string | null;
  shipping_method_name?: string | null;
  discount_amount?: number | string | null;
  discount_code?: string | null;
  status: string;
  payment_status?: string | null;
  fulfillment_status?: string | null;
  tags?: string[] | null;
  notes?: string | null;
  staff_notes?: string | null;
  status_logs?: StatusLogItem[] | null;
  review_email_pending?: boolean | null;
  delivered_at?: string | null;
  tracking_number?: string | null;
  courier_name?: string | null;
  tracking_url?: string | null;
  cancel_reason?: string | null;
  refund_amount?: number | string | null;
  created_at: string;
  updated_at: string;
}

export const mapOrderRow = (row: OrderRow): Order => ({
  id: row.id,
  order_number: row.order_number,
  customer_name: row.customer_name || undefined,
  customer_phone: row.customer_phone || undefined,
  customer_id: row.customer_id || undefined,
  items: (row.items || []) as CartItem[],
  subtotal: row.subtotal ? parseFloat(row.subtotal.toString()) : 0,
  total: row.total ? parseFloat(row.total.toString()) : 0,
  shipping_amount: row.shipping_amount ? parseFloat(row.shipping_amount.toString()) : 0,
  shipping_method_name: row.shipping_method_name || undefined,
  discount_amount: row.discount_amount ? parseFloat(row.discount_amount.toString()) : 0,
  discount_code: row.discount_code || undefined,
  status: row.status as Order['status'],
  payment_status: (row.payment_status as Order['payment_status']) || 'unpaid',
  fulfillment_status: (row.fulfillment_status as Order['fulfillment_status']) || 'unfulfilled',
  tags: row.tags || [],
  notes: row.notes || undefined,
  staff_notes: row.staff_notes || undefined,
  status_logs: (row.status_logs || []) as StatusLogItem[],
  review_email_pending: row.review_email_pending ?? false,
  delivered_at: row.delivered_at || undefined,
  tracking_number: row.tracking_number || undefined,
  courier_name: row.courier_name || undefined,
  tracking_url: row.tracking_url || undefined,
  cancel_reason: row.cancel_reason || undefined,
  refund_amount: row.refund_amount ? parseFloat(row.refund_amount.toString()) : undefined,
  created_at: row.created_at,
  updated_at: row.updated_at
});

export const isOrderFulfilled = (order: Order): boolean => {
  if (order.status === 'cancelled') return false;
  if (order.fulfillment_status === 'fulfilled') return true;
  if (['shipped', 'out_for_delivery', 'delivered'].includes(order.status)) return true;
  return false;
};

export const isOrderUnfulfilled = (order: Order): boolean => {
  if (order.status === 'cancelled' || order.status === 'refunded') return false;
  return !isOrderFulfilled(order);
};

export const isOrderPaid = (order: Order) => {
  // Authoritative real column (backfilled). Fall back to legacy notes-sniffing only if unset.
  if (order.payment_status) return order.payment_status === 'paid';
  const paymentMethod = extractPaymentMethodFromNotes(order.notes, null);
  if (!paymentMethod) return false;
  return isPrepaidPaymentMethod(paymentMethod);
};

export const getOrderPaymentMethod = (order: Order) => {
  return extractPaymentMethodFromNotes(order.notes, 'Cash on Delivery');
};

export const getDeliveryStatus = (status: Order['status']) => {
  if (status === 'delivered') return 'Delivered';
  if (status === 'shipped') return 'Shipped';
  if (status === 'out_for_delivery') return 'Out for Delivery';
  if (status === 'confirmed') return 'Confirmed';
  if (status === 'processing') return 'Processing';
  if (status === 'cancelled') return 'Cancelled';
  if (status === 'refunded') return 'Refunded';
  return 'Pending';
};

export const hasTimelineNote = (order: Order): boolean => {
  if (order.staff_notes && typeof order.staff_notes === 'string' && order.staff_notes.trim().length > 0) {
    return true;
  }
  if (order.status_logs && Array.isArray(order.status_logs)) {
    return order.status_logs.some(
      (l) => l.type === 'staff_note' || l.message === 'Admin commented' || (Boolean(l.notes && l.notes.trim()) && l.type !== 'creation' && l.type !== 'status_change')
    );
  }
  return false;
};

export const getTimelineNoteText = (order: Order): string => {
  if (order.status_logs && Array.isArray(order.status_logs)) {
    const noteLog = [...order.status_logs].reverse().find(
      (l) => l.type === 'staff_note' || l.message === 'Admin commented' || (Boolean(l.notes && l.notes.trim()) && l.type !== 'creation')
    );
    if (noteLog?.notes && noteLog.notes.trim()) return noteLog.notes.trim();
  }
  if (order.staff_notes && order.staff_notes.trim()) return order.staff_notes.trim();
  return 'Timeline note added';
};

/**
 * Formats order created_at into real local date and time with 12-hour AM/PM format (Asia/Karachi).
 * Example: "Nov 17, 5:26 AM"
 */
export const formatOrderDateTime = (dateStr: string | null | undefined): { date: string; time: string; full: string } => {
  if (!dateStr) return { date: '—', time: '', full: '—' };
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return { date: '—', time: '', full: '—' };
    const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'Asia/Karachi' });
    const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Karachi' });
    const full = `${date}, ${time}`;
    return { date, time, full };
  } catch {
    return { date: '—', time: '', full: '—' };
  }
};
