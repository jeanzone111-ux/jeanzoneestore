import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { checkRateLimit, getClientIp, tooManyRequests } from '@/lib/security/abuseProtection';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const rl = checkRateLimit(`assistant-fb:${await getClientIp()}`, { max: 40, windowMs: 300_000 });
  if (!rl.allowed) return tooManyRequests(rl.retryAfter);

  try {
    const body = (await req.json()) as {
      type?: 'feedback' | 'add_to_cart' | 'handoff' | 'order_converted';
      messageId?: string;
      sessionId?: string;
      orderId?: string;
      feedback?: 'up' | 'down';
      note?: string;
    };

    if (body.type === 'feedback' && (body.feedback === 'up' || body.feedback === 'down')) {
      const cleanNote = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : null;
      if (body.messageId) {
        await supabaseAdmin
          .from('assistant_messages')
          .update({
            feedback: body.feedback,
            ...(body.feedback === 'down' && cleanNote ? { marked_wrong: true, wrong_note: cleanNote } : {}),
          })
          .eq('id', body.messageId);
      } else if (body.sessionId) {
        // Session-level quick rating (stored safely inside assistant_sessions.metadata, zero schema change)
        const { data: sRow } = await supabaseAdmin
          .from('assistant_sessions')
          .select('metadata')
          .eq('id', body.sessionId)
          .maybeSingle();
        const prevMeta = (sRow?.metadata && typeof sRow.metadata === 'object' ? sRow.metadata : {}) as Record<string, unknown>;
        await supabaseAdmin
          .from('assistant_sessions')
          .update({
            metadata: {
              ...prevMeta,
              sessionRating: body.feedback,
              ...(cleanNote ? { sessionFeedbackNote: cleanNote } : {}),
            },
            updated_at: new Date().toISOString(),
          })
          .eq('id', body.sessionId);
      }
      return NextResponse.json({ ok: true });
    }

    if (body.type === 'add_to_cart' && body.sessionId) {
      const { data: row } = await supabaseAdmin
        .from('assistant_sessions')
        .select('add_to_cart_count')
        .eq('id', body.sessionId)
        .maybeSingle();
      await supabaseAdmin
        .from('assistant_sessions')
        .update({
          add_to_cart_count: Number(row?.add_to_cart_count || 0) + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', body.sessionId);
      return NextResponse.json({ ok: true });
    }

    if (body.type === 'handoff' && body.sessionId) {
      await supabaseAdmin
        .from('assistant_sessions')
        .update({ handoff_triggered: true, updated_at: new Date().toISOString() })
        .eq('id', body.sessionId);
      return NextResponse.json({ ok: true });
    }

    if (body.type === 'order_converted' && body.sessionId && body.orderId) {
      let resolvedOrderId = body.orderId;
      // If an order_number (e.g. TV-6825) was passed instead of UUID, resolve its real orders.id
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resolvedOrderId)) {
        const { data: ord } = await supabaseAdmin
          .from('orders')
          .select('id')
          .eq('order_number', resolvedOrderId)
          .maybeSingle();
        if (!ord?.id) return NextResponse.json({ ok: false }, { status: 200 });
        resolvedOrderId = ord.id;
      }
      await supabaseAdmin
        .from('assistant_sessions')
        .update({
          converted_order_id: resolvedOrderId,
          updated_at: new Date().toISOString(),
        })
        .eq('id', body.sessionId);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Feedback failed' }, { status: 500 });
  }
}
