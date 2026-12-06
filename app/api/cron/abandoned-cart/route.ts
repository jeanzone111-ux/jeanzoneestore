import { NextRequest, NextResponse } from 'next/server';
import { 
  getPendingAbandonmentEmails, 
  markAbandonmentEmailSent,
  purgeOldAbandonedCarts 
} from '@/lib/services/abandonedCarts';
import { sendTemplatedEmail } from '@/lib/email/sendTemplatedEmail';
import { getSettings } from '@/lib/services/settings';
import { getSiteUrl } from '@/lib/site-url-server';

/**
 * GET /api/cron/abandoned-cart
 * Vercel Cron job — runs daily.
 * 1) Purges abandoned carts older than 30 days to prevent DB storage bloat.
 * 2) Finds carts idle > 5 mins with customer email → sends abandonment email.
 */
export async function GET(req: NextRequest) {
  // Verify cron secret to prevent unauthorized calls
  const secret = req.headers.get('x-cron-secret') ?? req.nextUrl.searchParams.get('secret');
  const expectedSecret = process.env.CRON_SECRET || process.env.REVALIDATE_SECRET;
  if (expectedSecret && secret !== expectedSecret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // 1. Auto-purge old abandoned carts (>30 days) to prevent storage bloat
    let purgedCount = 0;
    try {
      const purgeRes = await purgeOldAbandonedCarts(30);
      purgedCount = purgeRes.count;
    } catch (purgeErr) {
      console.error('[abandoned-cart cron] Auto-purge failed:', purgeErr);
    }

    const settings = await getSettings();
    const siteUrl = await getSiteUrl(settings);

    // If abandoned cart emails are disabled in settings → skip email step
    if (settings.abandoned_cart_email_enabled === false) {
      return NextResponse.json({ skipped: true, reason: 'Abandoned cart emails disabled', purgedOldCarts: purgedCount });
    }

    const pendingCarts = await getPendingAbandonmentEmails();

    if (pendingCarts.length === 0) {
      return NextResponse.json({ processed: 0, purgedOldCarts: purgedCount });
    }

    let sent = 0;
    let failed = 0;

    for (const cart of pendingCarts) {
      if (!cart.customerEmail) continue;

      try {
        const checkoutUrl = cart.checkoutUrl || `${siteUrl}/cart?step=checkout`;

        const cartOrderPayload = {
          items: cart.items.map((i) => {
            const item = i as { price?: number; unit_price?: number; quantity?: number; [key: string]: unknown };
            const unit = Number(item.unit_price ?? item.price ?? 0);
            const qty = Number(item.quantity ?? 1) || 1;
            return {
              ...item,
              total: unit * qty,
            };
          }),
        };

        // Send to customer using the new editable template system
        const result = await sendTemplatedEmail('abandoned_cart', cart.customerEmail, {
          customer_name: cart.customerName || 'Customer',
          customer_phone: cart.customerPhone || '',
          checkout_url: checkoutUrl,
          order: cartOrderPayload,
          order_subtotal: Number(cart.subtotal),
          order_total: Number(cart.subtotal),
        });

        if (result.success) {
          await markAbandonmentEmailSent(cart.id);
          sent++;

          // Send admin alert using the admin editable template (with cart product images & variants)
          const adminEmail = settings.admin_notification_email || settings.smtp_email;
          if (adminEmail && settings.abandoned_cart_admin_notify !== false) {
            await sendTemplatedEmail('admin_abandoned_cart', adminEmail, {
              customer_name: cart.customerName || 'Unknown',
              customer_email: String(cart.customerEmail || ''),
              customer_phone: cart.customerPhone || '',
              checkout_url: checkoutUrl,
              order: cartOrderPayload,
              order_subtotal: Number(cart.subtotal),
              order_total: Number(cart.subtotal),
              last_activity: new Date(cart.lastActivity).toLocaleString(),
            }).catch(e => console.error('[abandoned-cart cron] Admin notify failed:', e));
          }
        } else {
          console.error(`[abandoned-cart cron] Email failed for cart ${cart.id}:`, result.error);
          failed++;
        }
      } catch (err) {
        console.error(`[abandoned-cart cron] Error processing cart ${cart.id}:`, err);
        failed++;
      }
    }

    console.log(`[abandoned-cart cron] Processed ${pendingCarts.length} carts: ${sent} sent, ${failed} failed`);
    return NextResponse.json({ processed: pendingCarts.length, sent, failed });
  } catch (err: unknown) {
    console.error('[abandoned-cart cron] Fatal error:', err);
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Internal Server Error' }, { status: 500 });
  }
}
