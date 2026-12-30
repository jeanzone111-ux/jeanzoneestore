import { NextRequest, NextResponse } from 'next/server';
import { revalidateTag } from 'next/cache';
import { requireAdmin } from '@/lib/auth/requireAdmin';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { maskAssistantPII } from '@/lib/ai/assistant-intent-guard';
import { getStoreCatalogProfile, getStoreOperationsSnapshot } from '@/lib/ai/assistant-tools';
import { getSettings } from '@/lib/services/settings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * One-Click Self-Training ("Improve from Searches") + Search Analytics API.
 * Strictly grounded in THIS store's own DB (products, categories, size guides, policies).
 * - Never auto-publishes customer text without explicit admin approval.
 * - Never learns prices, stock, discounts, or policies from customer text.
 * - Auto-snapshots assistant_brain_versions before publishing approvals for 1-click rollback.
 * - Writes every approval/rejection/generation to assistant_audit_logs.
 */

export async function GET(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const days = Math.max(1, Math.min(365, Number(req.nextUrl.searchParams.get('days')) || 30));
  const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();

  const [proposalsRes, msgsRes, auditRes] = await Promise.all([
    supabaseAdmin
      .from('assistant_improvement_proposals')
      .select('*')
      .order('asked_count', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(120),
    supabaseAdmin
      .from('assistant_messages')
      .select('id, role, content, masked_query, detected_intent, response_ms, zero_results, missing_size_chart_topic, feedback, marked_wrong, created_at')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(1000),
    supabaseAdmin
      .from('assistant_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40),
  ]);

  const msgs = msgsRes.data || [];
  const failedMap = new Map<string, { query: string; count: number; lastSeen: string }>();
  const missingChartMap = new Map<string, { topic: string; count: number }>();
  const intentCounts: Record<string, number> = {};
  const latencies: number[] = [];

  for (const m of msgs) {
    if (m.detected_intent) {
      intentCounts[m.detected_intent] = (intentCounts[m.detected_intent] || 0) + 1;
    }
    if (typeof m.response_ms === 'number' && m.response_ms > 0) {
      latencies.push(m.response_ms);
    }
    if (m.missing_size_chart_topic) {
      const k = String(m.missing_size_chart_topic).toLowerCase().trim();
      const prev = missingChartMap.get(k);
      if (prev) prev.count += 1;
      else missingChartMap.set(k, { topic: m.missing_size_chart_topic, count: 1 });
    }
    if (m.zero_results || m.feedback === 'down' || m.marked_wrong) {
      const rawQ = String(m.masked_query || '').trim();
      if (rawQ.length >= 3) {
        const key = rawQ.toLowerCase().replace(/\s+/g, ' ');
        const prev = failedMap.get(key);
        if (prev) prev.count += 1;
        else failedMap.set(key, { query: rawQ, count: 1, lastSeen: m.created_at });
      }
    }
  }

  latencies.sort((a, b) => a - b);
  const avgResponseMs =
    latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  const p95ResponseMs =
    latencies.length > 0 ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0;

  return NextResponse.json({
    days,
    proposals: proposalsRes.data || [],
    analytics: {
      failedSearches: Array.from(failedMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 25),
      missingSizeCharts: Array.from(missingChartMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 20),
      intentCounts,
      avgResponseMs,
      p95ResponseMs,
      sampleSize: msgs.length,
    },
    auditLogs: auditRes.data || [],
  });
}

export async function POST(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = (await req.json().catch(() => ({}))) as { days?: number };
    const days = Math.max(1, Math.min(90, Number(body.days) || 30));
    const sinceIso = new Date(Date.now() - days * 86_400_000).toISOString();

    const [msgsRes, existingTrainingRes, existingProposalsRes, profile, ops, settings] =
      await Promise.all([
        supabaseAdmin
          .from('assistant_messages')
          .select('id, role, content, masked_query, detected_intent, zero_results, missing_size_chart_topic, feedback, marked_wrong')
          .gte('created_at', sinceIso)
          .order('created_at', { ascending: false })
          .limit(800),
        supabaseAdmin.from('assistant_training').select('kind, input_text'),
        supabaseAdmin.from('assistant_improvement_proposals').select('kind, input_text, status'),
        getStoreCatalogProfile(),
        getStoreOperationsSnapshot(),
        getSettings(),
      ]);

    const existingKeys = new Set<string>();
    for (const r of existingTrainingRes.data || []) {
      existingKeys.add(`${r.kind}::${String(r.input_text || '').trim().toLowerCase()}`);
    }
    for (const p of existingProposalsRes.data || []) {
      if (p.status === 'pending' || p.status === 'approved') {
        existingKeys.add(`${p.kind}::${String(p.input_text || '').trim().toLowerCase()}`);
      }
    }

    const msgs = msgsRes.data || [];
    const failedCounts = new Map<string, { query: string; count: number }>();
    const missingCharts = new Map<string, { topic: string; count: number }>();

    for (const m of msgs) {
      if (m.missing_size_chart_topic) {
        const k = String(m.missing_size_chart_topic).toLowerCase().trim();
        const prev = missingCharts.get(k);
        if (prev) prev.count += 1;
        else missingCharts.set(k, { topic: m.missing_size_chart_topic, count: 1 });
      }
      if (m.zero_results || m.feedback === 'down' || m.marked_wrong) {
        const q = maskAssistantPII(String(m.masked_query || (m.role === 'user' ? m.content : '') || '')).trim();
        if (q.length >= 3 && q.length <= 120 && !/^\[(?:ORDER|PHONE|EMAIL)\]$/.test(q)) {
          const k = q.toLowerCase().replace(/\s+/g, ' ');
          const prev = failedCounts.get(k);
          if (prev) prev.count += 1;
          else failedCounts.set(k, { query: q, count: 1 });
        }
      }
    }

    const newProposals: Array<{
      kind: 'synonym' | 'qa' | 'instruction' | 'test_case' | 'needs_admin_answer' | 'store_task';
      title: string;
      input_text: string;
      output_text: string;
      source: string;
      confidence: number;
      asked_count: number;
    }> = [];

    // 1. Flag missing size charts as store_task proposals
    for (const mc of missingCharts.values()) {
      const key = `store_task::missing size chart: ${mc.topic.toLowerCase()}`;
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      newProposals.push({
        kind: 'store_task',
        title: `Missing size chart: ${mc.topic}`,
        input_text: `missing size chart: ${mc.topic}`,
        output_text: `Customers asked for a "${mc.topic}" size chart (${mc.count}x). Create a dedicated size guide in Admin → Size Guides.`,
        source: 'missing_size_chart_logs',
        confidence: 0.95,
        asked_count: mc.count,
      });
    }

    // 2. Analyze failed/unanswered queries strictly against THIS store's live DB
    const knownCategories = (profile.categories || []).map((c) => c.toLowerCase());
    for (const item of Array.from(failedCounts.values()).slice(0, 30)) {
      const qLower = item.query.toLowerCase();

      // Check if it's a policy/hours/address question grounded in store_settings / ops
      if (/\b(address|location|shop\s*kahan|store\s*kahan|dukan)\b/i.test(qLower)) {
        const sRec = settings as unknown as Record<string, unknown>;
        const addr = String(sRec.address || sRec.contact_address || sRec.store_address || '').trim();
        const key = addr ? `qa::${qLower}` : `needs_admin_answer::${qLower}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newProposals.push({
            kind: addr ? 'qa' : 'needs_admin_answer',
            title: 'Store address / location question',
            input_text: item.query,
            output_text: addr
              ? `Our store address is: ${addr}`
              : 'No store address is set in Store Settings yet. Type your answer or set address in Store Settings.',
            source: addr ? 'store_settings.address' : 'unanswered_search',
            confidence: addr ? 0.92 : 0.6,
            asked_count: item.count,
          });
        }
        continue;
      }

      const shippingSummary = ops.shippingMethods.length > 0
        ? ops.shippingMethods
            .map((m) => `${m.name}: ${settings.currency_symbol || 'Rs.'} ${m.cost}${m.estimated_days ? ` (${m.estimated_days})` : ''}`)
            .join(' · ')
        : '';

      if (/\b(shipping|delivery|dc|courier)\b/i.test(qLower) && shippingSummary) {
        const key = `qa::${qLower}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newProposals.push({
            kind: 'qa',
            title: 'Delivery / Shipping FAQ',
            input_text: item.query,
            output_text: `Delivery options (${ops.courierPartner}): ${shippingSummary}`,
            source: 'shipping_methods_db',
            confidence: 0.9,
            asked_count: item.count,
          });
        }
        continue;
      }

      // Check if a query token is a close typo of an existing store category -> propose a synonym!
      const words = qLower.split(/\s+/).filter((w) => w.length >= 4);
      let matchedCat: string | null = null;
      let typoWord: string | null = null;
      for (const w of words) {
        for (const cat of knownCategories) {
          if (cat !== w && (cat.startsWith(w.slice(0, 4)) || w.startsWith(cat.slice(0, 4)))) {
            matchedCat = cat;
            typoWord = w;
            break;
          }
        }
        if (matchedCat) break;
      }

      if (matchedCat && typoWord) {
        const key = `synonym::${typoWord}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newProposals.push({
            kind: 'synonym',
            title: `Map "${typoWord}" → "${matchedCat}"`,
            input_text: typoWord,
            output_text: matchedCat,
            source: 'categories_db_match',
            confidence: 0.82,
            asked_count: item.count,
          });
        }
      } else {
        // Otherwise surface as "needs your answer" or store catalog gap
        const key = `needs_admin_answer::${qLower}`;
        if (!existingKeys.has(key)) {
          existingKeys.add(key);
          newProposals.push({
            kind: 'needs_admin_answer',
            title: `Unanswered: ${item.query.slice(0, 50)}`,
            input_text: item.query,
            output_text: '',
            source: 'zero_result_or_dislike',
            confidence: 0.65,
            asked_count: item.count,
          });
        }
      }
    }

    if (newProposals.length > 0) {
      await supabaseAdmin.from('assistant_improvement_proposals').insert(newProposals);
    }

    await supabaseAdmin.from('assistant_audit_logs').insert({
      action: 'generate_proposals',
      summary: `Generated ${newProposals.length} self-training proposals from last ${days} days`,
      details: { days, count: newProposals.length },
    });

    return NextResponse.json({
      ok: true,
      created: newProposals.length,
    });
  } catch (err) {
    console.error('[Admin AI Improve POST]:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to generate proposals' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const body = (await req.json()) as {
      action: 'approve' | 'reject' | 'approve_all' | 'edit';
      id?: string;
      input_text?: string;
      output_text?: string;
      kind?: 'synonym' | 'qa' | 'instruction' | 'test_case' | 'needs_admin_answer' | 'store_task';
    };

    if (body.action === 'edit' && body.id) {
      const { error } = await supabaseAdmin
        .from('assistant_improvement_proposals')
        .update({
          input_text: String(body.input_text || '').trim(),
          output_text: String(body.output_text || '').trim(),
          ...(body.kind ? { kind: body.kind } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', body.id);
      if (error) throw error;
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'reject' && body.id) {
      const { error } = await supabaseAdmin
        .from('assistant_improvement_proposals')
        .update({ status: 'rejected', reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', body.id);
      if (error) throw error;
      await supabaseAdmin.from('assistant_audit_logs').insert({
        action: 'reject_proposal',
        summary: `Rejected proposal ${body.id}`,
        details: { id: body.id },
      });
      return NextResponse.json({ ok: true });
    }

    // Approve one or approve all pending actionable proposals (creates rollback snapshot first!)
    const query = supabaseAdmin
      .from('assistant_improvement_proposals')
      .select('*')
      .eq('status', 'pending');
    const { data: targets, error: fetchErr } =
      body.action === 'approve' && body.id ? await query.eq('id', body.id) : await query;
    if (fetchErr) throw fetchErr;

    const actionable = (targets || []).filter((p) => {
      if (p.kind === 'store_task') return false;
      if (!String(p.output_text || '').trim()) return false;
      return true;
    });

    if (actionable.length === 0) {
      return NextResponse.json(
        { error: 'No actionable proposals with answers to approve. Fill in answers for "Needs your answer" items first.' },
        { status: 400 }
      );
    }

    // Auto-snapshot current training before publishing so admin has 1-click rollback
    const { data: currentTraining } = await supabaseAdmin
      .from('assistant_training')
      .select('kind, title, input_text, output_text, active');
    const { data: latestVer } = await supabaseAdmin
      .from('assistant_brain_versions')
      .select('version_number')
      .order('version_number', { ascending: false })
      .limit(1)
      .maybeSingle();

    await supabaseAdmin.from('assistant_brain_versions').insert({
      version_number: Number(latestVer?.version_number || 0) + 1,
      label: `Before approving ${actionable.length} proposal(s)`,
      brain_json: { items: currentTraining || [] },
      item_count: (currentTraining || []).length,
    });

    const trainingRows = actionable.map((p) => ({
      kind: p.kind === 'needs_admin_answer' ? 'qa' : p.kind,
      title: String(p.title || p.input_text).slice(0, 120),
      input_text: String(p.input_text || '').trim(),
      output_text: String(p.output_text || '').trim(),
      active: true,
    }));

    const { error: insErr } = await supabaseAdmin.from('assistant_training').insert(trainingRows);
    if (insErr) throw insErr;

    const approvedIds = actionable.map((p) => p.id);
    await supabaseAdmin
      .from('assistant_improvement_proposals')
      .update({ status: 'approved', reviewed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .in('id', approvedIds);

    await supabaseAdmin.from('assistant_audit_logs').insert({
      action: body.action === 'approve_all' ? 'approve_all_proposals' : 'approve_proposal',
      summary: `Approved & published ${approvedIds.length} training item(s) with rollback snapshot`,
      details: { approvedIds },
    });

    try { revalidateTag('assistant-training', 'max'); } catch {}

    return NextResponse.json({ ok: true, approvedCount: approvedIds.length });
  } catch (err) {
    console.error('[Admin AI Improve PATCH]:', err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Proposal update failed' },
      { status: 500 }
    );
  }
}
