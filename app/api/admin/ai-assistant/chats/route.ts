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
      .limit(80),
    supabaseAdmin
      .from('assistant_messages')
      .select('id, role, content, products_shown, feedback, marked_wrong, tokens_used, created_at')
      .order('created_at', { ascending: false })
      .limit(600),
  ]);

  if (sessionsRes.error) {
    return NextResponse.json({ error: sessionsRes.error.message }, { status: 500 });
  }

  const sessions = sessionsRes.data || [];
  const msgs = msgStatsRes.data || [];

  // Auto-Learning Insights: Aggregate top recurring customer questions from real chats!
  const queryCounts = new Map<string, { text: string; count: number }>();
  let productsRecommended = 0;
  for (const m of msgs) {
    if (m.role === 'user' && typeof m.content === 'string') {
      const clean = m.content.trim();
      const norm = clean.toLowerCase().replace(/\s+/g, ' ');
      if (norm.length >= 3 && norm.length <= 120 && !/^(hi|hello|ok|aoa|salam|load more|aur dikhao|or dikhao)$/i.test(norm)) {
        const prev = queryCounts.get(norm);
        if (prev) prev.count += 1;
        else queryCounts.set(norm, { text: clean, count: 1 });
      }
    } else if (m.role === 'assistant' && Array.isArray(m.products_shown)) {
      productsRecommended += m.products_shown.length;
    }
  }

  const trendingQueries = Array.from(queryCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const uniqueVisitors = new Set(sessions.map((s) => String(s.visitor_id || s.id))).size;

  const recentDislikeFeedback = msgs
    .filter((m) => m.feedback === 'down' || Boolean(m.marked_wrong))
    .slice(0, 20)
    .map((m) => ({
      id: m.id,
      content: typeof m.content === 'string' ? m.content.slice(0, 180) : '',
      feedback: m.feedback,
      note: (m as unknown as { wrong_note?: string | null }).wrong_note || null,
      created_at: m.created_at,
    }));

  const stats = {
    totalChats: sessions.length,
    uniqueVisitors,
    productsRecommended,
    addToCarts: sessions.reduce((s, row) => s + Number(row.add_to_cart_count || 0), 0),
    ordersFromChat: sessions.filter((r) => Boolean(r.converted_order_id)).length,
    whatsappHandoffs: sessions.filter((r) => Boolean(r.handoff_triggered)).length,
    thumbsUp: msgs.filter((m) => m.feedback === 'up').length,
    thumbsDown: msgs.filter((m) => m.feedback === 'down').length,
    markedWrong: msgs.filter((m) => Boolean(m.marked_wrong)).length,
    totalTokens: msgs.reduce((s, m) => s + Number(m.tokens_used || 0), 0),
  };

  return NextResponse.json({ sessions, stats, trendingQueries, recentDislikeFeedback });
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
