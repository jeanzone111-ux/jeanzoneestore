import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { checkRateLimit, getClientIp, tooManyRequests, verifyBotShield } from '@/lib/security/abuseProtection';

export async function POST(request: NextRequest) {
  try {
    // Abuse shield: 5 messages / hour / IP (bots were able to spam rows + email).
    const rl = checkRateLimit(`contact:${await getClientIp()}`, { max: 5, windowMs: 3_600_000 });
    if (!rl.allowed) return tooManyRequests(rl.retryAfter);

    const body = await request.json();
    const { name, email, subject, message } = body;

    // Invisible bot shield (honeypot + minimum-time), same SSOT as checkout.
    const shield = verifyBotShield({
      honeypot: typeof body.honeypot === 'string' ? body.honeypot : typeof body.website_url_hp === 'string' ? body.website_url_hp : undefined,
      renderedAt: typeof body.renderedAt === 'number' ? body.renderedAt : undefined,
    });
    if (!shield.allowed) {
      return NextResponse.json({ success: false, error: shield.reason || 'Automated submission detected.' }, { status: 400 });
    }

    if (!name || !email || !message) {
      return NextResponse.json({ success: false, error: 'Name, email, and message are required.' }, { status: 400 });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json({ success: false, error: 'Invalid email address.' }, { status: 400 });
    }

    // Persist the message first so it is never lost (fixes F0-1: form previously
    // fired an email and stored nothing). Best-effort: if the contact_messages
    // migration hasn't been applied yet, log and continue with the notification.
    try {
      const { error: insertError } = await supabaseAdmin
        .from('contact_messages')
        .insert({ name, email, subject: subject || null, message });
      if (insertError) {
        console.warn('[API Contact] Could not persist contact message:', insertError.message);
      }
    } catch (persistErr) {
      console.warn('[API Contact] contact_messages persist skipped:', persistErr);
    }

    // Admin notification (transactional notice, not a customer email-ordering flow).
    const { onContactForm } = await import('@/lib/email/triggers');
    await onContactForm({ name, email, subject: subject || 'Contact Form Message', message });

    return NextResponse.json({ success: true, message: 'Your message has been sent. We will get back to you shortly.' });
  } catch (error: unknown) {
    console.error('[API Contact] Failed:', error);
    const message = error instanceof Error ? error.message : 'Failed to send message.';
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
