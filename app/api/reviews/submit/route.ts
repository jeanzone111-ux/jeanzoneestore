import { NextResponse, after } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { normalizePkPhone } from '@/lib/phone';
import { checkRateLimit, getClientIp, tooManyRequests, verifyBotShield } from '@/lib/security/abuseProtection';

export async function POST(request: Request) {
  try {
    // Abuse shield: 5 reviews / hour / IP (unapproved spam still costs storage).
    const rl = checkRateLimit(`review:${await getClientIp()}`, { max: 5, windowMs: 3_600_000 });
    if (!rl.allowed) return tooManyRequests(rl.retryAfter);

    const body = await request.json();
    const { productId, customerName, contact, customerPhone, customerEmail, rating, comment, images } = body;

    // Invisible bot shield (honeypot + minimum-time), same SSOT as checkout.
    const shield = verifyBotShield({
      honeypot: typeof body.honeypot === 'string' ? body.honeypot : typeof body.website_url_hp === 'string' ? body.website_url_hp : undefined,
      renderedAt: typeof body.renderedAt === 'number' ? body.renderedAt : undefined,
    });
    if (!shield.allowed) {
      return NextResponse.json({ error: shield.reason || 'Automated submission detected.' }, { status: 400 });
    }

    if (!productId || !customerName || !rating) {
      return NextResponse.json({ error: 'Missing required review fields' }, { status: 400 });
    }

    const rawContact = (contact || customerEmail || customerPhone || '').trim();
    const isEmail = rawContact.includes('@');
    const finalPhone = !isEmail && rawContact ? rawContact : (customerPhone || null);
    const finalEmail = isEmail ? rawContact : (customerEmail || null);

    // Insert immediately for instant UX; verify-purchase badge runs non-blocking via after().
    const { data, error } = await supabaseAdmin
      .from('reviews')
      .insert({
        product_id: productId,
        customer_name: customerName,
        customer_phone: finalPhone,
        customer_email: finalEmail,
        rating: Number(rating),
        comment: comment || null,
        images: Array.isArray(images) ? images.filter(Boolean) : [],
        approved: false,
        is_verified_purchase: false,
      })
      .select('*')
      .single();

    if (error) throw error;

    // Background verified-purchase check (never blocks customer submit response)
    const reviewId = data.id;
    after(async () => {
      try {
        const orFilters: string[] = [];
        const nat = finalPhone ? normalizePkPhone(finalPhone) : '';
        if (nat) {
          orFilters.push(`customer_phone.eq.${nat}`);
          orFilters.push(`customer_phone.eq.+92${nat.slice(1)}`);
        }
        if (finalEmail) orFilters.push(`customer_email.ilike.${finalEmail}`);
        if (orFilters.length === 0) return;

        const { data: matchOrder } = await supabaseAdmin
          .from('orders')
          .select('id')
          .or(orFilters.join(','))
          .limit(1);

        if (matchOrder && matchOrder.length > 0) {
          await supabaseAdmin
            .from('reviews')
            .update({ is_verified_purchase: true })
            .eq('id', reviewId);
        }
      } catch (e) {
        console.error('[Submit Review] background verify-purchase check failed:', e);
      }
    });

    return NextResponse.json({
      success: true,
      review: {
        id: data.id,
        productId: data.product_id,
        customerName: data.customer_name,
        customerPhone: data.customer_phone,
        customerEmail: data.customer_email,
        rating: data.rating,
        comment: data.comment,
        approved: data.approved,
        hidden: data.hidden,
        images: data.images || [],
        createdAt: data.created_at,
      },
    });
  } catch (error: unknown) {
    console.error('[Submit Review API Error]:', error);
    const message = error instanceof Error ? error.message : 'Failed to submit review';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export const dynamic = 'force-dynamic';
