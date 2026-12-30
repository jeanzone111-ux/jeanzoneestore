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

  const daysParam = Number(req.nextUrl.searchParams.get('days')) || 30;
  const days = Math.max(1, Math.min(365, daysParam));
  const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();

  const [sessionsRes, msgStatsRes] = await Promise.all([
    supabaseAdmin
      .from('assistant_sessions')
      .select('*')
      .gte('updated_at', sinceIso)
      .order('updated_at', { ascending: false })
      .limit(120),
    supabaseAdmin
      .from('assistant_messages')
      .select('id, role, content, masked_query, detected_intent, response_ms, zero_results, products_shown, feedback, marked_wrong, wrong_note, provider, tokens_used, created_at')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(1000),
  ]);

  if (sessionsRes.error) {
    return NextResponse.json({ error: sessionsRes.error.message }, { status: 500 });
  }

  const sessions = sessionsRes.data || [];
  const msgs = msgStatsRes.data || [];

  // Auto-Learning Insights: Aggregate top recurring customer questions, top recommended products & fast-router ratio!
  const queryCounts = new Map<string, { text: string; count: number }>();
  const prodCounts = new Map<string, { name: string; count: number }>();
  let productsRecommended = 0;
  let assistantRepliesCount = 0;
  let fastRouterRepliesCount = 0;

  for (const m of msgs) {
    if (m.role === 'user' && typeof m.content === 'string') {
      const clean = m.content.trim();
      const norm = clean.toLowerCase().replace(/\s+/g, ' ');
      if (norm.length >= 3 && norm.length <= 120 && !/^(hi|hello|ok|aoa|salam|load more|aur dikhao|or dikhao)$/i.test(norm)) {
        const prev = queryCounts.get(norm);
        if (prev) prev.count += 1;
        else queryCounts.set(norm, { text: clean, count: 1 });
      }
    } else if (m.role === 'assistant') {
      assistantRepliesCount++;
      if ((m as unknown as { provider?: string }).provider === 'fast-router') {
        fastRouterRepliesCount++;
      }
      if (Array.isArray(m.products_shown)) {
        productsRecommended += m.products_shown.length;
        for (const p of m.products_shown as Array<{ name?: string }>) {
          const pname = String(p?.name || '').trim();
          if (!pname) continue;
          const prev = prodCounts.get(pname);
          if (prev) prev.count += 1;
          else prodCounts.set(pname, { name: pname, count: 1 });
        }
      }
    }
  }

  const pageCounts = new Map<string, number>();
  for (const s of sessions) {
    const p = String(s.page_path || '/').split('?')[0] || '/';
    pageCounts.set(p, (pageCounts.get(p) || 0) + 1);
  }

  const trendingQueries = Array.from(queryCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const topRecommendedProducts = Array.from(prodCounts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const topEntryPages = Array.from(pageCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([page, count]) => ({ page, count }));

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

  const thumbsUp = msgs.filter((m) => m.feedback === 'up').length;
  const thumbsDown = msgs.filter((m) => m.feedback === 'down').length;
  const addToCarts = sessions.reduce((s, row) => s + Number(row.add_to_cart_count || 0), 0);

  const stats = {
    totalChats: sessions.length,
    uniqueVisitors,
    productsRecommended,
    addToCarts,
    ordersFromChat: sessions.filter((r) => Boolean(r.converted_order_id)).length,
    whatsappHandoffs: sessions.filter((r) => Boolean(r.handoff_triggered)).length,
    thumbsUp,
    thumbsDown,
    markedWrong: msgs.filter((m) => Boolean(m.marked_wrong)).length,
    totalTokens: msgs.reduce((s, m) => s + Number(m.tokens_used || 0), 0),
    satisfactionPct: thumbsUp + thumbsDown > 0 ? Math.round((thumbsUp / (thumbsUp + thumbsDown)) * 100) : null,
    cartConversionPct: uniqueVisitors > 0 ? Math.min(100, Math.round((addToCarts / uniqueVisitors) * 100)) : 0,
    fastRouterPct: assistantRepliesCount > 0 ? Math.round((fastRouterRepliesCount / assistantRepliesCount) * 100) : 0,
  };

  return NextResponse.json({
    days,
    sessions,
    stats,
    trendingQueries,
    recentDislikeFeedback,
    topRecommendedProducts,
    topEntryPages,
  });
}

export async function DELETE(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const olderThanDays = Math.max(7, Math.min(365, Number(req.nextUrl.searchParams.get('olderThanDays')) || 90));
    const cutoffIso = new Date(Date.now() - olderThanDays * 86_400_000).toISOString();

    const { count, error } = await supabaseAdmin
      .from('assistant_sessions')
      .delete({ count: 'exact' })
      .lt('updated_at', cutoffIso);

    if (error) throw error;

    await supabaseAdmin.from('assistant_audit_logs').insert({
      action: 'retention_cleanup',
      summary: `Deleted ${count || 0} chat sessions older than ${olderThanDays} days`,
      details: { olderThanDays, deleted: count || 0 },
    });

    return NextResponse.json({ ok: true, deleted: count || 0, olderThanDays });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Retention cleanup failed' },
      { status: 500 }
    );
  }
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
