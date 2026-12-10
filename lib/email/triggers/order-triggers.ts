import { getAdminSettings } from '@/lib/services/settings';
import { getProductById } from '@/lib/services/products';
import { updateOrderDetails } from '@/lib/services/orders';
import { sendTemplatedEmail } from '../sendTemplatedEmail';
import { getAdminNotificationEmail } from './adminEmail';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { CartItem, Order } from '@/lib/types';

/** Order shape as received by email triggers. Accepts the real `Order` plus the
 * legacy/camelCase fields some callers include. */
type TriggerOrder = Partial<Order> & {
  id: string;
  customerId?: string;
  shipping_address?: { email?: string } | null;
};

/** Loosely-typed customer shape used when composing trigger emails. */
interface TriggerCustomer {
  email?: string;
  name?: string;
  phone?: string;
  [key: string]: unknown;
}

// 5. Order Placed (checkout success) trigger
export async function onOrderPlaced(order: TriggerOrder, customer: TriggerCustomer) {
  try {
    const orderAny = order as unknown as { customer_email?: string; customerEmail?: string };
    let customerEmail = customer?.email || orderAny?.customer_email || orderAny?.customerEmail || order?.shipping_address?.email;
    let resolvedCustomer = customer || {};

    if (!customerEmail && order.customerId) {
      try {
        const { data: cust } = await supabaseAdmin
          .from('customers')
          .select('email, name, phone')
          .eq('id', order.customerId)
          .maybeSingle();
        if (cust?.email) {
          customerEmail = cust.email;
        }
        if (cust) {
          resolvedCustomer = { ...resolvedCustomer, name: cust.name, phone: cust.phone, email: cust.email };
        }
      } catch (err) {
        console.error('Failed to load customer details for order placed trigger:', err);
      }
    }

    if (!customerEmail && order.notes) {
      const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
      const match = order.notes.match(emailRegex);
      if (match) {
        customerEmail = match[0];
        if (!resolvedCustomer.email) {
          resolvedCustomer.email = customerEmail;
        }
      }
    }

    if (customerEmail) {
      await sendTemplatedEmail('order_placed', customerEmail, { order: order as unknown as Record<string, unknown> & { id?: string; orderNumber?: string; createdAt?: string; total?: number; subtotal?: number; status?: string; customerName?: string; customerPhone?: string; notes?: string; shipping_address?: Record<string, unknown>; items?: unknown[] }, customer: resolvedCustomer });
    }

    await notifyAdminNewOrder(order, resolvedCustomer);

    if (order.items && order.items.length > 0) {
      await checkLowStock(order.items);
    }
  } catch (error) {
    console.error('[Email Trigger] onOrderPlaced failed:', error);
  }
}

// 6. Admin notification on new order
export async function notifyAdminNewOrder(order: TriggerOrder, customer: TriggerCustomer) {
  try {
    const adminEmail = await getAdminNotificationEmail();
    if (adminEmail) {
      await sendTemplatedEmail('admin_new_order', adminEmail, { order: order as unknown as Parameters<typeof sendTemplatedEmail>[2]["order"], customer });
    }
  } catch (error) {
    console.error('[Email Trigger] notifyAdminNewOrder failed:', error);
  }
}

// 7. Order Status Changed trigger
export async function onOrderStatusChange(order: TriggerOrder, customer: TriggerCustomer, newStatus: string) {
  try {
    const orderAny = order as unknown as { customer_email?: string; customerEmail?: string };
    let customerEmail = customer?.email || orderAny?.customer_email || orderAny?.customerEmail || order?.shipping_address?.email;
    let resolvedCustomer = customer || {};

    if (!customerEmail && order.customerId) {
      try {
        const { data: cust } = await supabaseAdmin
          .from('customers')
          .select('email, name, phone')
          .eq('id', order.customerId)
          .maybeSingle();
        if (cust?.email) {
          customerEmail = cust.email;
        }
        if (cust) {
          resolvedCustomer = { ...resolvedCustomer, name: cust.name, phone: cust.phone, email: cust.email };
        }
      } catch (err) {
        console.error('Failed to load customer details for order status trigger:', err);
      }
    }

    if (!customerEmail && order.notes) {
      const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
      const match = order.notes.match(emailRegex);
      if (match) {
        customerEmail = match[0];
        if (!resolvedCustomer.email) {
          resolvedCustomer.email = customerEmail;
        }
      }
    }

    if (!customerEmail) {
      console.warn('[Email Trigger] onOrderStatusChange aborted: customer has no email address.');
      return;
    }

    const statusMap: Record<string, string> = {
      confirmed: 'order_confirmed',
      processing: 'order_processing',
      shipped: 'order_shipped',
      out_for_delivery: 'order_out_for_delivery',
      delivered: 'order_delivered',
      cancelled: 'order_cancelled',
      refunded: 'order_refunded'
    };

    const templateType = statusMap[newStatus];
    if (!templateType) {
      console.log(`[Email Trigger] No template registered for status: ${newStatus}`);
      return;
    }

    await sendTemplatedEmail(templateType, customerEmail, { order: order as unknown as Record<string, unknown> & { id?: string; orderNumber?: string; createdAt?: string; total?: number; subtotal?: number; status?: string; customerName?: string; customerPhone?: string; notes?: string; shipping_address?: Record<string, unknown>; items?: unknown[] }, customer: resolvedCustomer });

    if (newStatus === 'delivered') {
      console.log(`[Email Trigger] Order delivered. Marking review request as pending.`);
      await updateOrderDetails(order.id, {
        reviewEmailPending: true,
        deliveredAt: new Date().toISOString()
      });
    } else if (newStatus === 'cancelled') {
      await notifyAdminOrderCancelled(order, resolvedCustomer);
    }
  } catch (error) {
    console.error('[Email Trigger] onOrderStatusChange failed:', error);
  }
}

// 8. Admin alert when order is cancelled
export async function notifyAdminOrderCancelled(order: TriggerOrder, customer: TriggerCustomer) {
  try {
    const adminEmail = await getAdminNotificationEmail();
    if (adminEmail) {
      await sendTemplatedEmail('admin_order_cancelled', adminEmail, { order: order as unknown as Parameters<typeof sendTemplatedEmail>[2]["order"], customer });
    }
  } catch (error) {
    console.error('[Email Trigger] notifyAdminOrderCancelled failed:', error);
  }
}

// 9. Low stock check and alert trigger
export async function checkLowStock(items: CartItem[]) {
  try {
    const settings = await getAdminSettings();
    const globalThreshold = settings.low_stock_threshold ?? 5;
    const adminEmail = await getAdminNotificationEmail();

    if (!adminEmail) return;

    for (const item of items) {
      const productId = item.product?.id;
      if (!productId) continue;

      const product = await getProductById(productId);
      if (!product) continue;

      if (product.has_variants && item.selected_variant) {
        const variant = product.variants.find(v => v.id === item.selected_variant?.id);
        if (variant && variant.active) {
          const threshold = variant.inventory_threshold !== undefined && variant.inventory_threshold !== null && variant.inventory_threshold > 0
            ? variant.inventory_threshold
            : (product.inventory_threshold !== undefined && product.inventory_threshold !== null && product.inventory_threshold > 0
               ? product.inventory_threshold
               : globalThreshold);

          if (variant.stock <= threshold) {
            const variantInfo = [variant.color, variant.size, variant.material, variant.custom_value].filter(Boolean).join(' / ');
            const displayName = variantInfo ? `${product.name} (${variantInfo})` : product.name;
            console.log(`[Email Trigger] Low stock alert triggered for variant '${displayName}' (Stock: ${variant.stock}, Threshold: ${threshold})`);

            await sendTemplatedEmail('admin_low_stock', adminEmail, {
              product: {
                ...product,
                name: displayName,
                stock: variant.stock,
                variant,
              },
            });
          }
        }
      } else {
        const threshold = product.inventory_threshold !== undefined && product.inventory_threshold !== null && product.inventory_threshold > 0
          ? product.inventory_threshold
          : globalThreshold;

        if (product.stock <= threshold) {
          console.log(`[Email Trigger] Low stock alert triggered for '${product.name}' (Stock: ${product.stock}, Threshold: ${threshold})`);
          await sendTemplatedEmail('admin_low_stock', adminEmail, { product });
        }
      }
    }
  } catch (error) {
    console.error('[Email Trigger] checkLowStock failed:', error);
  }
}
