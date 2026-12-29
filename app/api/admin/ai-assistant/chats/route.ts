import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const sessionId = req.nextUrl.searchParams.get('sessionId');
  if (sessionId) {
    const { data: messages, error } = await supabaseAdmin
      .from('assistant_messages')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ messages: messages || [] });
  }

  const [sessionsRes, msgStatsRes] = await Promise.all([
    supabaseAdmin
      .from('assistant_sessions')
      .select('*')
      .order('updated_at', { ascending: false })
      .limit(50),
    supabaseAdmin
      .from('assistant_messages')
      .select('id, role, feedback, marked_wrong, tokens_used, created_at')
      .order('created_at', { ascending: false })
      .limit(500),
  ]);

  if (sessionsRes.error) {
    return NextResponse.json({ error: sessionsRes.error.message }, { status: 500 });
  }

  const sessions = sessionsRes.data || [];
  const msgs = msgStatsRes.data || [];

  const stats = {
    totalChats: sessions.length,
    addToCarts: sessions.reduce((s, row) => s + Number(row.add_to_cart_count || 0), 0),
    ordersFromChat: sessions.filter((r) => Boolean(r.converted_order_id)).length,
    whatsappHandoffs: sessions.filter((r) => Boolean(r.handoff_triggered)).length,
    thumbsUp: msgs.filter((m) => m.feedback === 'up').length,
    thumbsDown: msgs.filter((m) => m.feedback === 'down').length,
    markedWrong: msgs.filter((m) => Boolean(m.marked_wrong)).length,
    totalTokens: msgs.reduce((s, m) => s + Number(m.tokens_used || 0), 0),
  };

  return NextResponse.json({ sessions, stats });
}

export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = await req.json();
    const messageId = String(body.messageId || '');
    if (!messageId) return NextResponse.json({ error: 'Missing messageId' }, { status: 400 });

    const { data, error } = await supabaseAdmin
      .from('assistant_messages')
      .update({
        marked_wrong: Boolean(body.marked_wrong),
        wrong_note: typeof body.wrong_note === 'string' ? body.wrong_note.trim() : null,
      })
      .eq('id', messageId)
      .select('*')
      .single();

    if (error) throw error;
    return NextResponse.json({ message: data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Update failed' },
      { status: 500 }
    );
  }
}
