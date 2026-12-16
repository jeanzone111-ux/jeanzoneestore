import { NextRequest, NextResponse } from 'next/server';
import { CartItem } from '@/lib/types';
import { checkRateLimit, getClientIp, tooManyRequests } from '@/lib/security/abuseProtection';
import { createOrder } from '@/lib/services/orders/create';
import { StockValidationError } from '@/lib/services/orders/stockCheck';

interface CheckoutPayload {
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  items?: CartItem[];
  subtotal?: number;
  total?: number;
  notes?: string;
  shippingCost?: number;
  discountAmount?: number;
  /** Applied coupon code — re-validated server-side before persisting. */
  discountCode?: string;
  shippingMethodName?: string;
  shippingAddress?: {
    name?: string;
    phone?: string;
    email?: string;
    address1?: string;
    address2?: string;
    city?: string;
    postalCode?: string;
    country?: string;
    latitude?: number | null;
    longitude?: number | null;
    paymentMethod?: string;
  };
  idempotencyKey?: string;
  honeypot?: string;
  renderedAt?: number;
}

export async function POST(req: NextRequest) {
  try {
    const rl = checkRateLimit(`checkout:${await getClientIp()}`, {
      max: 25,
      windowMs: 60_000,
    });
    if (!rl.allowed) return tooManyRequests(rl.retryAfter);

    const body = (await req.json().catch(() => null)) as CheckoutPayload | null;
    if (!body || !Array.isArray(body.items) || body.items.length === 0) {
      return NextResponse.json({ error: 'Your cart is empty.' }, { status: 400 });
    }

    const order = await createOrder({
      customerName: body.customerName,
      customerPhone: body.customerPhone,
      customerEmail: body.customerEmail,
      items: body.items,
      subtotal: Number(body.subtotal ?? 0),
      total: Number(body.total ?? 0),
      notes: body.notes,
      shippingCost: body.shippingCost,
      discountAmount: body.discountAmount,
      discountCode: typeof body.discountCode === 'string' ? body.discountCode : undefined,
      shippingMethodName: body.shippingMethodName,
      shippingAddress: body.shippingAddress,
      idempotencyKey: body.idempotencyKey,
      honeypot: body.honeypot,
      renderedAt: body.renderedAt,
      skipSecurity: false,
    });

    return NextResponse.json({ success: true, order });
  } catch (err: unknown) {
    if (err instanceof StockValidationError) {
      return NextResponse.json(
        {
          error: err.message,
          code: err.code,
          stockIssues: err.stockIssues,
        },
        { status: 409 }
      );
    }

    const message = err instanceof Error ? err.message : 'Failed to place order.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
