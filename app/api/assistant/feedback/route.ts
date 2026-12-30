import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { getClientIp, tooManyRequests } from '@/lib/security/abuseProtection';
import { checkPersistentRateLimit } from '@/lib/security/persistentRateLimit';

export const dynamic = 'force-dynamic';

/**
 * Verifies that `sessionId` is strictly owned by `visitorId` before allowing ANY
 * mutation on `assistant_sessions` or `assistant_messages` (prevents cross-visitor tampering
 * even though this route writes via service_role because assistant tables deny anon access).
 */
async function verifySessionOwner(sessionId: string, visitorId: string): Promise<boolean> {
  if (!sessionId || !visitorId) return false;
  const { data } = await supabaseAdmin
    .from('assistant_sessions')
    .select('id')
    .eq('id', sessionId)
    .eq('visitor_id', visitorId)
    .maybeSingle();
  return Boolean(data?.id);
}

export async function POST(req: NextRequest) {
  const ip = await getClientIp();
  const rl = await checkPersistentRateLimit(`assistant-fb:ip:${ip}`, { max: 40, windowMs: 300_000 });
  if (!rl.allowed) return tooManyRequests(rl.retryAfter);

  try {
    const body = (await req.json()) as {
      type?: 'feedback' | 'add_to_cart' | 'handoff' | 'order_converted';
      messageId?: string;
      sessionId?: string;
      visitorId?: string;
      orderId?: string;
      feedback?: 'up' | 'down';
      note?: string;
    };

    const visitorId = String(body.visitorId || '').trim().slice(0, 64);
    if (!visitorId) {
      return NextResponse.json({ error: 'Unauthorized session context' }, { status: 403 });
    }

    if (body.type === 'feedback' && (body.feedback === 'up' || body.feedback === 'down')) {
      const cleanNote = typeof body.note === 'string' ? body.note.trim().slice(0, 300) : null;
      if (body.messageId) {
        // Verify message belongs to a session owned by THIS visitorId
        const { data: msgRow } = await supabaseAdmin
          .from('assistant_messages')
          .select('id, session_id')
          .eq('id', body.messageId)
          .maybeSingle();
        if (!msgRow?.session_id || !(await verifySessionOwner(String(msgRow.session_id), visitorId))) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        await supabaseAdmin
          .from('assistant_messages')
          .update({
            feedback: body.feedback,
            ...(body.feedback === 'down' && cleanNote ? { marked_wrong: true, wrong_note: cleanNote } : {}),
          })
          .eq('id', body.messageId);
        return NextResponse.json({ ok: true });
      }

      if (body.sessionId) {
        if (!(await verifySessionOwner(body.sessionId, visitorId))) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        const { data: sRow } = await supabaseAdmin
          .from('assistant_sessions')
          .select('metadata')
          .eq('id', body.sessionId)
          .eq('visitor_id', visitorId)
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
          .eq('id', body.sessionId)
          .eq('visitor_id', visitorId);
        return NextResponse.json({ ok: true });
      }

      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    if (body.type === 'add_to_cart' && body.sessionId) {
      if (!(await verifySessionOwner(body.sessionId, visitorId))) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      const { data: row } = await supabaseAdmin
        .from('assistant_sessions')
        .select('add_to_cart_count')
        .eq('id', body.sessionId)
        .eq('visitor_id', visitorId)
        .maybeSingle();
      await supabaseAdmin
        .from('assistant_sessions')
        .update({
          add_to_cart_count: Number(row?.add_to_cart_count || 0) + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', body.sessionId)
        .eq('visitor_id', visitorId);
      return NextResponse.json({ ok: true });
    }

    if (body.type === 'handoff' && body.sessionId) {
      if (!(await verifySessionOwner(body.sessionId, visitorId))) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      await supabaseAdmin
        .from('assistant_sessions')
        .update({ handoff_triggered: true, updated_at: new Date().toISOString() })
        .eq('id', body.sessionId)
        .eq('visitor_id', visitorId);
      return NextResponse.json({ ok: true });
    }

    if (body.type === 'order_converted' && body.sessionId && body.orderId) {
      if (!(await verifySessionOwner(body.sessionId, visitorId))) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
      }
      let resolvedOrderId = body.orderId;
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
        .eq('id', body.sessionId)
        .eq('visitor_id', visitorId);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  } catch {
    return NextResponse.json({ error: 'Feedback failed' }, { status: 500 });
  }
}
