'use server';

import { after } from 'next/server';
import { extractPaymentMethodFromNotes, isPrepaidPaymentMethod } from '@/lib/utils/paymentMethodLabel';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { Order, CartItem, StatusLogItem } from '@/lib/types';
import { getItemImageUrl } from '@/lib/utils/formatVariant';
import { getCustomerSession } from '@/lib/utils/customer-auth';
import { setCustomerSessionCookie } from '@/lib/utils/customer-auth';
import { isValidPkMobile, normalizePkPhone } from '@/lib/phone';
import { verifyOrderSecurity } from '@/lib/security/abuseProtection';
import { mapOrder, OrderRow, slimOrderItemsForStorage } from './types';
import { StockValidationError, validateCartItemsStock, formatStockIssueMessage } from './stockCheck';
import { repriceItemsFromDb, validateOrderQuantities } from './priceCalc';
import { syncContactToLeadsAndCustomer } from '@/lib/services/leads/syncContactLead';
import { getSettings } from '@/lib/services/settings';
import { isFeatureEnabled } from '@/lib/features/premium';
import {
  computeOrderDiscountBreakdown,
  computeFinalTotal,
  extractCouponCodeFromNotes,
} from '@/lib/pricing/discounts';

interface ServerCouponRow {
  id: string;
  code: string;
  discount_type: 'percentage' | 'fixed';
  value: number | string;
  min_cart_amount?: number | string | null;
  active?: boolean | null;
}

/** Minimal customer row shape used during guest customer resolution. */
interface CustomerLookupRow {
  id: string;
  phone?: string | null;
  email?: string | null;
  password_hash?: string | null;
}

export const createOrder = async (order: {
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  items: CartItem[];
  subtotal: number;
  total: number;
  notes?: string;
  shippingCost?: number;
  discountAmount?: number;
  /** Coupon code selected in cart — re-validated and re-priced server-side. */
  discountCode?: string;
  shippingMethodName?: string;
  /** Structured shipping address — written to order_addresses (source of truth going forward). */
  shippingAddress?: {
    name?: string; phone?: string; email?: string;
    address1?: string; address2?: string; city?: string; postalCode?: string;
    country?: string; latitude?: number | null; longitude?: number | null; paymentMethod?: string;
  };
  idempotencyKey?: string;
  honeypot?: string;
  renderedAt?: number;
  skipSecurity?: boolean;
}): Promise<Order> => {
  try {
    // Server-side phone validation first (pure CPU, 0ms) — blocks junk before touching DB.
    if (!order.customerPhone || !isValidPkMobile(order.customerPhone)) {
      throw new Error('A valid Pakistani mobile number is required (e.g. 0300 1234567).');
    }
    const normalizedPhone = normalizePkPhone(order.customerPhone);
    order = {
      ...order,
      customerPhone: normalizedPhone,
      shippingAddress: order.shippingAddress
        ? { ...order.shippingAddress, phone: normalizePkPhone(order.shippingAddress.phone || normalizedPhone) }
        : order.shippingAddress,
    };

    // Run security check, customer session lookup, live DB stock check and
    // settings (for authoritative discount rules) in parallel
    const [secCheck, session, stockCheck, pricingSettings] = await Promise.all([
      order.skipSecurity
        ? Promise.resolve({ allowed: true as const })
        : verifyOrderSecurity({
            phone: normalizedPhone,
            honeypot: order.honeypot,
            renderedAt: order.renderedAt,
          }),
      getCustomerSession(),
      validateCartItemsStock(order.items || []),
      getSettings(),
    ]);

    if (!secCheck.allowed) {
      console.warn('[orders] createOrder blocked by security guard:', secCheck.reason);
      throw new Error(secCheck.reason || 'Order submission blocked due to suspicious activity.');
    }

    if (stockCheck.issues.length > 0) {
      throw new StockValidationError(
        formatStockIssueMessage(stockCheck.issues),
        stockCheck.issues
      );
    }

    // ── Strict quantity validation BEFORE any DB work (blocks -1, 0, fractions, >100) ──
    validateOrderQuantities(order.items || []);

    // ── Authoritative server-side DB pricing (NEVER trust client unit_price or total) ──
    const { pricedItems, subtotal, itemCount } = repriceItemsFromDb(
      order.items || [],
      stockCheck.productMap
    );

    const requestedCouponCode = (order.discountCode?.trim() || extractCouponCodeFromNotes(order.notes) || '').toUpperCase();
    if (requestedCouponCode && /[\s,;]/.test(requestedCouponCode)) {
      throw new Error('Only one coupon code can be applied per order.');
    }
    let appliedCoupon: { id: string; code: string; discount_type: 'percentage' | 'fixed'; value: number } | null = null;

    if (requestedCouponCode) {
      const { data: couponData, error: couponError } = await supabaseAdmin
        .from('coupons')
        .select('*')
        .eq('code', requestedCouponCode)
        .eq('active', true)
        .maybeSingle();

      if (couponError) {
        console.error('[orders] coupon lookup failed:', couponError);
        throw new Error('Could not validate coupon. Please try again.');
      }

      const couponRow = couponData as (ServerCouponRow & {
        max_uses?: number | null;
        used_count?: number | null;
        expires_at?: string | null;
      }) | null;
      if (!couponRow || couponRow.active !== true) {
        throw new Error(`Coupon "${requestedCouponCode}" is no longer valid. Please remove it and try again.`);
      }

      if (couponRow.expires_at && Date.parse(couponRow.expires_at) < Date.now()) {
        throw new Error(`Coupon "${couponRow.code}" has expired.`);
      }
      if (
        typeof couponRow.max_uses === 'number' &&
        couponRow.max_uses > 0 &&
        typeof couponRow.used_count === 'number' &&
        couponRow.used_count >= couponRow.max_uses
      ) {
        throw new Error(`Coupon "${couponRow.code}" has reached its usage limit.`);
      }

      const minCart = Number(couponRow.min_cart_amount || 0);
      if (minCart > 0 && subtotal < minCart) {
        throw new Error(`Minimum order amount of Rs. ${minCart} is required for coupon "${couponRow.code}".`);
      }

      appliedCoupon = {
        id: couponRow.id,
        code: couponRow.code.toUpperCase(),
        discount_type: couponRow.discount_type,
        value: Number(couponRow.value),
      };
    }

    const rawShippingCost = Number(order.shippingCost ?? 0);
    if (!Number.isFinite(rawShippingCost) || rawShippingCost < 0) {
      throw new Error('Invalid shipping cost.');
    }
    const shippingCost = Math.round(rawShippingCost * 100) / 100;
    const discountBreakdown = computeOrderDiscountBreakdown({
      subtotal,
      itemCount,
      coupon: appliedCoupon,
      rules: {
        volumeDiscountsEnabled: isFeatureEnabled(pricingSettings, 'volume_discounts'),
        volumeDiscountThreshold: pricingSettings.volume_discount_threshold ?? 3,
        volumeDiscountPercentage: pricingSettings.volume_discount_percentage ?? 10,
      },
    });
    const finalTotal = computeFinalTotal(subtotal, discountBreakdown.discountAmount, shippingCost);
    order = {
      ...order,
      items: pricedItems,
      subtotal,
      shippingCost,
      total: finalTotal,
      discountAmount: discountBreakdown.discountAmount,
    };

    let customerId = session ? session.id : null;

    // Auto-create/lookup guest customer record if phone or email is provided and customer is not logged in
    if (!customerId && (order.customerPhone || order.customerEmail)) {
      try {
        const orderEmail = order.customerEmail ? order.customerEmail.trim().toLowerCase() : null;
        const orderPhone = order.customerPhone ? normalizePkPhone(order.customerPhone) : null;

        let byEmail: CustomerLookupRow | null = null;
        let byPhone: CustomerLookupRow | null = null;

        const [emailRes, phoneRes] = await Promise.all([
          orderEmail
            ? supabaseAdmin
                .from('customers')
                .select('id, phone, email, password_hash')
                .eq('email', orderEmail)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
          orderPhone
            ? supabaseAdmin
                .from('customers')
                .select('id, phone, email, password_hash')
                .eq('phone', orderPhone)
                .maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);

        byEmail = emailRes.data;
        byPhone = phoneRes.data;

        if (byEmail && byPhone) {
          if (byEmail.id === byPhone.id) {
            customerId = byEmail.id;
          } else {
            // Two different rows found.
            // If neither has a password_hash, merge byPhone into byEmail
            if (!byEmail.password_hash && !byPhone.password_hash) {
              await supabaseAdmin.from('orders').update({ customer_id: byEmail.id }).eq('customer_id', byPhone.id);
              await supabaseAdmin.from('customers').delete().eq('id', byPhone.id);
              await supabaseAdmin.from('customers').update({ phone: orderPhone }).eq('id', byEmail.id);
              customerId = byEmail.id;
            } else if (byEmail.password_hash) {
              customerId = byEmail.id;
            } else {
              customerId = byPhone.id;
            }
          }
        } else if (byEmail) {
          customerId = byEmail.id;
          if (!byEmail.phone && orderPhone) {
            await supabaseAdmin.from('customers').update({ phone: orderPhone }).eq('id', byEmail.id);
          }
        } else if (byPhone) {
          customerId = byPhone.id;
          if (!byPhone.email && orderEmail) {
            await supabaseAdmin.from('customers').update({ email: orderEmail }).eq('id', byPhone.id);
          }
        } else {
          // Neither exists, create guest customer record
          const { data: newCustomer } = await supabaseAdmin
            .from('customers')
            .insert({
              name: order.customerName || 'Guest Customer',
              phone: orderPhone,
              email: orderEmail,
              password_hash: null
            })
            .select('id')
            .maybeSingle();

          if (newCustomer) {
            customerId = newCustomer.id;
          }
        }
      } catch (err) {
        console.error('Failed to auto-create guest customer:', err);
      }
    }

    // Initialize the timeline with the creation event
    const initialLogs: StatusLogItem[] = [
      {
        id: crypto.randomUUID(),
        type: 'creation',
        message: 'Order created clicked by customer on WhatsApp',
        created_at: new Date().toISOString()
      }
    ];

    // Check if the order is pre-paid (transfer/digital options selected at checkout)
    const paymentMethod = extractPaymentMethodFromNotes(order.notes, 'Cash on Delivery');
    const isPaidOption = isPrepaidPaymentMethod(paymentMethod);

    if (isPaidOption) {
      initialLogs.push({
        id: crypto.randomUUID(),
        type: 'payment',
        message: `Payment of Rs. ${order.total.toLocaleString()} processed via ${paymentMethod}`,
        notes: 'Status: Paid',
        created_at: new Date().toISOString()
      });
    }

    // Idempotency check: if an order with this idempotency key was already created, return it
    if (order.idempotencyKey) {
      const { data: existing } = await supabaseAdmin
        .from('orders')
        .select('*')
        .eq('idempotency_key', order.idempotencyKey)
        .maybeSingle();
      if (existing) {
        console.log('[orders] Idempotent hit: order already created for key', order.idempotencyKey);
        return mapOrder(existing);
      }
    }

    // Retry up to 3 times on 23505 (duplicate order_number)
    let data: OrderRow | undefined;
    let insertAttempt = 0;
    const MAX_ATTEMPTS = 3;
    // Unguessable public handle for /order/[token] (64 hex chars).
    const accessToken = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, '');
    while (insertAttempt < MAX_ATTEMPTS) {
      insertAttempt++;
      const { data: result, error: insertError } = await supabaseAdmin
        .from('orders')
        .insert({
          customer_name: order.customerName,
          customer_phone: order.customerPhone,
          customer_id: customerId,
          items: slimOrderItemsForStorage(order.items),
          subtotal: order.subtotal,
          total: order.total,
          shipping_amount: order.shippingCost ?? 0,
          discount_amount: order.discountAmount ?? 0,
          discount_code: appliedCoupon?.code ?? null,
          coupon_id: appliedCoupon?.id ?? null,
          coupon_discount_amount: discountBreakdown.couponDiscountAmount,
          volume_discount_amount: discountBreakdown.volumeDiscountAmount,
          shipping_method_name: order.shippingMethodName || null,
          notes: order.notes,
          status: 'pending',
          status_logs: initialLogs,
          idempotency_key: order.idempotencyKey || null,
          access_token: accessToken,
        })
        .select('*')
        .single();

      if (insertError) {
        const pgCode = (insertError as { code?: string })?.code;
        if (pgCode === '23505') {
          if (order.idempotencyKey) {
            const { data: existing } = await supabaseAdmin
              .from('orders')
              .select('*')
              .eq('idempotency_key', order.idempotencyKey)
              .maybeSingle();
            if (existing) {
              return mapOrder(existing);
            }
          }
          if (insertAttempt < MAX_ATTEMPTS) {
            console.warn(`[orders] 23505 duplicate order_number, retry ${insertAttempt}/${MAX_ATTEMPTS}`);
            await new Promise(r => setTimeout(r, 150));
            continue;
          }
        }
        throw insertError;
      }
      data = result;
      break;
    }

    if (!data) {
      throw new Error('[orders] Failed to create order after retries');
    }
    const orderRow: OrderRow = data;
    const mapped = mapOrder(orderRow);
    // Ensure the in-memory order always carries the token for the success/WhatsApp flow.
    if (!mapped.access_token) mapped.access_token = accessToken;

    // Structured line-items + address in parallel (additive; failures never block the order).
    try {
      const itemRows = (order.items || []).map((item) => {
        const it = item as CartItem & {
          price?: number;
          product_id?: string;
          variant_id?: string;
          name?: string;
          sku?: string;
          image_url?: string;
          discountAmount?: number;
        };
        const qty = it.quantity ?? 1;
        const unit = Number(it.unit_price ?? it.price ?? it.product?.price ?? 0);
        return {
          order_id: orderRow.id,
          product_id: it.product?.id ?? it.product_id ?? null,
          variant_id: it.selected_variant?.id ?? it.variant_id ?? null,
          name: it.product?.name ?? it.name ?? null,
          sku: it.selected_variant?.sku ?? it.sku ?? null,
          image_url: getItemImageUrl(it) ?? null,
          variant_label: it.selected_variant?.custom_value ?? null,
          unit_price: unit,
          quantity: qty,
          item_discount: Number(it.discountAmount ?? 0),
          line_total: Number(it.total ?? unit * qty),
        };
      });

      const relPromises: Promise<unknown>[] = [];
      if (itemRows.length > 0) {
        relPromises.push(supabaseAdmin.from('order_items').insert(itemRows) as unknown as Promise<unknown>);
      }

      const a = order.shippingAddress;
      if (a && (a.address1 || a.city || a.phone)) {
        relPromises.push(
          supabaseAdmin.from('order_addresses').insert({
            order_id: orderRow.id,
            type: 'shipping',
            name: a.name ?? order.customerName ?? null,
            phone: a.phone ?? order.customerPhone ?? null,
            email: a.email ?? order.customerEmail ?? null,
            address1: a.address1 ?? null,
            address2: a.address2 ?? null,
            city: a.city ?? null,
            postal_code: a.postalCode ?? null,
            country: a.country ?? 'Pakistan',
            latitude: a.latitude ?? null,
            longitude: a.longitude ?? null,
            payment_method: a.paymentMethod ?? null,
          }) as unknown as Promise<unknown>
        );
      }

      if (relPromises.length > 0) {
        await Promise.all(relPromises);
      }
    } catch (structErr) {
      console.error('[orders] structured items/address insert skipped:', structErr);
    }

    // ── Inventory deduction + guest session cookie in parallel ─────────────
    // Local deduction runs first; POS stock sync runs non-blocking in after() so checkout never stalls.
    const postOrderTasks: Promise<unknown>[] = [];
    if (process.env.AUTO_DEDUCT_STOCK !== 'false') {
      postOrderTasks.push(
        (async () => {
          try {
            const { error: stockErr } = await supabaseAdmin.rpc('deduct_stock_for_order', {
              p_order_id: orderRow.id,
            });
            if (stockErr) {
              console.error('[orders] stock deduction failed:', stockErr);
            } else {
              // Non-blocking Store -> POS stock delta sync (never stalls checkout).
              try {
                const { pushOrderStockDeltaToPos } = await import('@/lib/services/inventory/stock-sync');
                await pushOrderStockDeltaToPos(
                  orderRow.id,
                  (order.items || [])
                    .filter((it) => it.product?.id)
                    .map((it) => ({
                      product_id: it.product.id,
                      variant_id: it.selected_variant?.id ?? null,
                      delta: -(it.quantity ?? 1),
                      notes: `Online order #${orderRow.order_number || orderRow.id.slice(0, 8)}`,
                    }))
                );
              } catch (posErr) {
                console.warn('[orders] post-checkout POS stock push skipped:', posErr);
              }
              // Targeted slug-only revalidation (never wipe all products on order).
              try {
                const slugs = Array.from(
                  new Set(
                    (order.items || [])
                      .map((it) => it.product?.slug)
                      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                  )
                );
                if (slugs.length > 0) {
                  const { revalidateSyncBatch } = await import('@/lib/revalidate');
                  await revalidateSyncBatch({ productSlugs: slugs });
                }
              } catch (revalErr) {
                console.warn('[orders] post-checkout inventory revalidation skipped:', revalErr);
              }
            }
          } catch (stockErr) {
            console.error('[orders] stock deduction threw:', stockErr);
          }
        })()
      );
    }

    if (!session && customerId) {
      postOrderTasks.push(
        setCustomerSessionCookie({
          id: customerId,
          name: order.customerName || 'Guest Customer',
          email: order.customerEmail ? order.customerEmail.trim().toLowerCase() : null,
          phone: order.customerPhone || null,
        }).catch((loginErr) => {
          console.error('[orders] auto-login after order skipped:', loginErr);
        })
      );
    }

    if (postOrderTasks.length > 0) {
      await Promise.all(postOrderTasks);
    }

    // Dispatch customer & admin order confirmation emails + lead sync asynchronously (kept alive via Next.js after() on Workers/Vercel)
    const runOrderEmails = async () => {
      try {
        await syncContactToLeadsAndCustomer(
          {
            name: order.customerName,
            phone: order.customerPhone,
            email: order.customerEmail,
            source: 'order',
          },
          { syncCustomer: false }
        );
      } catch (leadErr) {
        console.warn('[orders] lead sync failed:', leadErr);
      }
      try {
        const { onOrderPlaced } = await import('@/lib/email/triggers');
        await onOrderPlaced(mapped, {
          email: order.customerEmail || undefined,
          name: order.customerName || undefined,
          phone: order.customerPhone || undefined,
        });
      } catch (emailErr) {
        console.error('[orders] onOrderPlaced email trigger failed:', emailErr);
      }
    };
    try {
      after(runOrderEmails);
    } catch {
      void runOrderEmails();
    }

    return mapped;
  } catch (error) {
    // Expected stale-cart / sold-out conflict (HTTP 409): never pollute failed_order_attempts.
    if (error instanceof StockValidationError) {
      throw error;
    }

    console.error('[orders] createOrder failed:', JSON.stringify(error, Object.getOwnPropertyNames(error)));
    console.error('[orders] createOrder failed raw:', error);

    try {
      await supabaseAdmin.from('failed_order_attempts').insert({
        customer_name: order.customerName || null,
        customer_phone: order.customerPhone || null,
        customer_email: order.customerEmail || null,
        cart_items: order.items || [],
        subtotal: order.subtotal || 0,
        total: order.total || 0,
        shipping_cost: order.shippingCost || 0,
        shipping_method_name: order.shippingMethodName || null,
        shipping_address: order.shippingAddress || null,
        error_code: (error as { code?: string })?.code || 'ORDER_CREATE_ERROR',
        error_message: (error as Error)?.message || String(error),
        idempotency_key: order.idempotencyKey || null,
      });
    } catch (logErr) {
      console.error('[orders] failed to log failed_order_attempt:', logErr);
    }

    throw error;
  }
};
