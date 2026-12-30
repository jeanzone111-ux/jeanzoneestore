'use client';

import React, { useEffect, useState, useCallback } from 'react';
import {
  Sparkles,
  Loader2,
  Check,
  X,
  RefreshCw,
  AlertCircle,
  Trash2,
} from '@/components/common/Icons';
import { Download } from 'lucide-react';
import { toast } from 'sonner';

interface ProposalRow {
  id: string;
  kind: 'synonym' | 'qa' | 'instruction' | 'test_case' | 'needs_admin_answer' | 'store_task';
  title: string;
  input_text: string;
  output_text: string;
  source: string;
  confidence: number;
  asked_count: number;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

interface ImproveAnalytics {
  failedSearches: Array<{ query: string; count: number; lastSeen: string }>;
  missingSizeCharts: Array<{ topic: string; count: number }>;
  intentCounts: Record<string, number>;
  avgResponseMs: number;
  p95ResponseMs: number;
  sampleSize: number;
}

interface AuditLogRow {
  id: string;
  action: string;
  summary: string;
  created_at: string;
}

export default function AssistantImprovePanel({
  onTrainingUpdated,
}: {
  onTrainingUpdated?: () => void;
}) {
  const [days, setDays] = useState<number>(30);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [approvingAll, setApprovingAll] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [cleaningRetention, setCleaningRetention] = useState(false);
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [analytics, setAnalytics] = useState<ImproveAnalytics>({
    failedSearches: [],
    missingSizeCharts: [],
    intentCounts: {},
    avgResponseMs: 0,
    p95ResponseMs: 0,
    sampleSize: 0,
  });
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});

  const loadData = useCallback(async (rangeDays: number) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/ai-assistant/improve?days=${rangeDays}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load search insights');
      setProposals(data.proposals || []);
      if (data.analytics) setAnalytics(data.analytics);
      setAuditLogs(data.auditLogs || []);
      const nextDrafts: Record<string, string> = {};
      for (const p of (data.proposals || []) as ProposalRow[]) {
        nextDrafts[p.id] = p.output_text || '';
      }
      setDraftAnswers(nextDrafts);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load insights');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(days);
  }, [days, loadData]);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/improve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Scan failed');
      toast.success(
        data.created > 0
          ? `Found ${data.created} new grounded proposal(s) from customer searches!`
          : 'All recent searches are already covered — no new gaps found.'
      );
      await loadData(days);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Scan failed');
    } finally {
      setGenerating(false);
    }
  };

  const handleProposalAction = async (
    action: 'approve' | 'reject',
    row: ProposalRow
  ) => {
    setBusyId(row.id);
    try {
      // Save edited output_text first if changed
      const editedOut = (draftAnswers[row.id] ?? row.output_text).trim();
      if (action === 'approve' && editedOut !== (row.output_text || '').trim()) {
        await fetch('/api/admin/ai-assistant/improve', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'edit',
            id: row.id,
            input_text: row.input_text,
            output_text: editedOut,
          }),
        });
      }
      const res = await fetch('/api/admin/ai-assistant/improve', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id: row.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed');
      toast.success(
        action === 'approve'
          ? 'Approved & published to AI Brain (rollback snapshot saved)!'
          : 'Proposal rejected.'
      );
      await loadData(days);
      if (action === 'approve') onTrainingUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Action failed');
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveAll = async () => {
    setApprovingAll(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/improve', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve_all' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Approve all failed');
      toast.success(`Published ${data.approvedCount} proposal(s) with rollback snapshot!`);
      await loadData(days);
      onTrainingUpdated?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Approve all failed');
    } finally {
      setApprovingAll(false);
    }
  };

  const handleRetentionCleanup = async () => {
    setCleaningRetention(true);
    try {
      const res = await fetch('/api/admin/ai-assistant/chats?olderThanDays=90', {
        method: 'DELETE',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cleanup failed');
      toast.success(`Cleaned up ${data.deleted || 0} chat sessions older than 90 days.`);
      await loadData(days);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Cleanup failed');
    } finally {
      setCleaningRetention(false);
    }
  };

  const handleExportCsv = () => {
    const rows = [
      ['Type', 'Query / Topic', 'Count'],
      ...analytics.failedSearches.map((f) => ['Failed/Unanswered Search', f.query, String(f.count)]),
      ...analytics.missingSizeCharts.map((m) => ['Missing Size Chart', m.topic, String(m.count)]),
    ];
    const csv = rows
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-search-insights-${days}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const pendingProposals = proposals.filter((p) => p.status === 'pending' && p.kind !== 'store_task');
  const storeTasks = proposals.filter((p) => p.status === 'pending' && p.kind === 'store_task');

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#e94560]" />
              <span>One-Click Self-Training &amp; Search Insights</span>
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Scans failed/unanswered customer searches (PII-masked) against your store&apos;s own DB. Nothing publishes without your approval.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs font-bold text-gray-800 cursor-pointer"
            >
              <option value={7}>Last 7 Days</option>
              <option value={30}>Last 30 Days</option>
              <option value={90}>Last 90 Days</option>
            </select>
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#e94560] hover:bg-[#d63b54] disabled:opacity-70 text-white text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>{generating ? 'Scanning...' : 'Improve from Searches'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-xs font-bold text-gray-700 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
            <div className="text-[11px] font-bold text-gray-500 uppercase">Avg Response</div>
            <div className="text-lg font-extrabold text-gray-900 mt-0.5">
              {analytics.avgResponseMs > 0 ? `${(analytics.avgResponseMs / 1000).toFixed(2)}s` : '—'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-gray-50 border border-gray-100">
            <div className="text-[11px] font-bold text-gray-500 uppercase">p95 Latency</div>
            <div className="text-lg font-extrabold text-gray-900 mt-0.5">
              {analytics.p95ResponseMs > 0 ? `${(analytics.p95ResponseMs / 1000).toFixed(2)}s` : '—'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-100">
            <div className="text-[11px] font-bold text-amber-700 uppercase">Failed Searches</div>
            <div className="text-lg font-extrabold text-amber-900 mt-0.5">
              {analytics.failedSearches.length}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-100">
            <div className="text-[11px] font-bold text-rose-700 uppercase">Missing Charts</div>
            <div className="text-lg font-extrabold text-rose-900 mt-0.5">
              {analytics.missingSizeCharts.length}
            </div>
          </div>
        </div>
      </div>

      {/* Pending Proposals Queue */}
      <div className="bg-white border border-gray-200 rounded-2xl p-5 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-gray-900">
              Pending Training Proposals ({pendingProposals.length})
            </h3>
            <p className="text-xs text-gray-500">
              Review, edit answers for &ldquo;Needs your answer&rdquo;, then Approve. Every approval creates a rollback snapshot.
            </p>
          </div>
          {pendingProposals.length > 0 && (
            <button
              type="button"
              onClick={handleApproveAll}
              disabled={approvingAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 text-white text-xs font-bold cursor-pointer"
            >
              {approvingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
              <span>Approve All Ready</span>
            </button>
          )}
        </div>

        {loading ? (
          <div className="py-8 text-center text-xs text-gray-500 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading insights...
          </div>
        ) : pendingProposals.length === 0 ? (
          <div className="py-6 text-center text-xs text-gray-500 bg-gray-50 rounded-xl border border-dashed border-gray-200">
            No pending proposals right now. Click <strong>Improve from Searches</strong> to scan recent customer questions.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pendingProposals.map((p) => (
              <div
                key={p.id}
                className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/50 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold uppercase ${
                        p.kind === 'needs_admin_answer'
                          ? 'bg-amber-100 text-amber-800'
                          : p.kind === 'synonym'
                          ? 'bg-indigo-100 text-indigo-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {p.kind === 'needs_admin_answer' ? 'Needs Your Answer' : p.kind}
                    </span>
                    <span className="text-xs font-bold text-gray-900">{p.input_text}</span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-gray-500">
                    <span>Asked {p.asked_count}x</span>
                    <span>·</span>
                    <span>{Math.round(Number(p.confidence || 0.7) * 100)}% conf</span>
                    <span>·</span>
                    <span className="font-mono">{p.source}</span>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={draftAnswers[p.id] ?? p.output_text}
                  onChange={(e) =>
                    setDraftAnswers((prev) => ({ ...prev, [p.id]: e.target.value }))
                  }
                  placeholder={
                    p.kind === 'needs_admin_answer'
                      ? 'Type the verified answer for this customer question before approving...'
                      : 'Answer / mapped target...'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-gray-200 bg-white text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-[#e94560]/30"
                />

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={busyId === p.id}
                    onClick={() => handleProposalAction('reject', p)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-rose-50 hover:text-rose-700 text-xs font-bold text-gray-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Reject
                  </button>
                  <button
                    type="button"
                    disabled={busyId === p.id || !(draftAnswers[p.id] ?? p.output_text).trim()}
                    onClick={() => handleProposalAction('approve', p)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                  >
                    {busyId === p.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>Approve &amp; Publish</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Store Tasks (Missing Size Charts & Catalog Gaps) */}
      {storeTasks.length > 0 && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 space-y-2.5">
          <h3 className="text-sm font-extrabold text-amber-900 flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4" />
            <span>Store Tasks: Missing Size Charts &amp; Catalog Gaps ({storeTasks.length})</span>
          </h3>
          {storeTasks.map((task) => (
            <div
              key={task.id}
              className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-white border border-amber-200/80"
            >
              <div>
                <div className="text-xs font-bold text-gray-900">{task.title}</div>
                <div className="text-xs text-gray-600">{task.output_text}</div>
              </div>
              <button
                type="button"
                disabled={busyId === task.id}
                onClick={() => handleProposalAction('reject', task)}
                className="px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-xs font-bold text-gray-700 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Failed Searches + Audit Log + Retention */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-extrabold text-gray-900">
            Top Failed / Disliked Searches (PII-Masked)
          </h3>
          {analytics.failedSearches.length === 0 ? (
            <p className="text-xs text-gray-500">No zero-result or disliked searches in this range.</p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {analytics.failedSearches.map((f, idx) => (
                <div
                  key={`${f.query}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-gray-50 text-xs"
                >
                  <span className="font-medium text-gray-800 truncate">{f.query}</span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 font-bold shrink-0">
                    {f.count}x
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-extrabold text-gray-900">Admin Audit Log &amp; Retention</h3>
            <button
              type="button"
              onClick={handleRetentionCleanup}
              disabled={cleaningRetention}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-bold cursor-pointer"
            >
              {cleaningRetention ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Trash2 className="w-3 h-3" />
              )}
              <span>Purge &gt;90d Chats</span>
            </button>
          </div>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-gray-500">No audit entries yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {auditLogs.map((log) => (
                <div key={log.id} className="px-3 py-2 rounded-lg bg-gray-50 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-gray-800">{log.action}</span>
                    <span className="text-[11px] text-gray-400">
                      {new Date(log.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="text-gray-600 mt-0.5">{log.summary}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
