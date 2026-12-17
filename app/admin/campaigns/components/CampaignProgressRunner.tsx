'use client';

import React from 'react';
import {
  Play,
  Clock,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from '@/components/common/Icons';

export interface CampaignRecord {
  id: string;
  title: string;
  subject: string;
  status: string;
  provider_mode: string;
  total_count: number;
  sent_count: number;
  failed_count: number;
  pending_count: number;
  last_error?: string | null;
  created_at: string;
}

export interface CampaignRecipientLog {
  id: string;
  email: string;
  name?: string;
  source_type?: string;
  status: 'pending' | 'sent' | 'failed' | 'skipped';
  provider_used?: string | null;
  error_message?: string | null;
  sent_at?: string | null;
}

interface CampaignProgressRunnerProps {
  campaign: CampaignRecord | null;
  recipients: CampaignRecipientLog[];
  isDispatching: boolean;
  pausing?: boolean;
  pendingKey?: string | null;
  onStartOrResume: () => void;
  onPause: () => void;
  onRetryFailed: () => void;
}

export function CampaignProgressRunner({
  campaign,
  recipients,
  isDispatching,
  pausing = false,
  pendingKey = null,
  onStartOrResume,
  onPause,
  onRetryFailed,
}: CampaignProgressRunnerProps) {
  const anyPending = pendingKey !== null;
  if (!campaign) return null;

  const total = Math.max(1, campaign.total_count || 0);
  const done = campaign.sent_count || 0;
  const failed = campaign.failed_count || 0;
  const remaining = campaign.pending_count ?? Math.max(0, total - done - failed);
  const pct = Math.min(100, Math.round(((done + failed) / total) * 100));

  return (
    <div className="bg-white dark:bg-[#16162a] rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-black text-gray-900 dark:text-white truncate">{campaign.title}</h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                campaign.status === 'completed'
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : campaign.status === 'running'
                    ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : campaign.status === 'paused'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
              }`}
            >
              {campaign.status}
            </span>
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 truncate mt-0.5">Subject: {campaign.subject}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {remaining > 0 && !isDispatching && (
            <button
              type="button"
              onClick={onStartOrResume}
              disabled={anyPending}
              aria-busy={pendingKey === 'resume' || undefined}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pendingKey === 'resume' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
              <span>{done > 0 ? `Resume (${remaining} left)` : `Start Sending (${remaining})`}</span>
            </button>
          )}
          {isDispatching && (
            <button
              type="button"
              onClick={onPause}
              disabled={pausing}
              aria-busy={pausing || undefined}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pausing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clock className="h-3.5 w-3.5" />}
              <span>{pausing ? 'Pausing...' : 'Pause Sending'}</span>
            </button>
          )}
          {failed > 0 && !isDispatching && (
            <button
              type="button"
              onClick={onRetryFailed}
              disabled={anyPending}
              aria-busy={pendingKey === 'retry-failed' || undefined}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {pendingKey === 'retry-failed' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
              <span>Retry Failed ({failed})</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200/70 dark:border-white/10">
          <div className="text-[10px] font-bold uppercase text-gray-500">Total Recipients</div>
          <div className="text-lg font-black text-gray-900 dark:text-white mt-0.5">{campaign.total_count}</div>
        </div>
        <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/50">
          <div className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">Sent (Done)</div>
          <div className="text-lg font-black text-emerald-900 dark:text-emerald-100 mt-0.5">{done}</div>
        </div>
        <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-800/50">
          <div className="text-[10px] font-bold uppercase text-indigo-700 dark:text-indigo-300">Remaining</div>
          <div className="text-lg font-black text-indigo-900 dark:text-indigo-100 mt-0.5">{remaining}</div>
        </div>
        <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-800/50">
          <div className="text-[10px] font-bold uppercase text-rose-700 dark:text-rose-300">Failed</div>
          <div className="text-lg font-black text-rose-900 dark:text-rose-100 mt-0.5">{failed}</div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="space-y-1.5">
        <div className="flex justify-between text-[11px] font-bold text-gray-600 dark:text-gray-300">
          <span>{isDispatching ? 'Dispatching batches safely...' : 'Progress'}</span>
          <span>{pct}%</span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-gray-100 dark:bg-gray-800 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
        {campaign.last_error && (
          <div className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
            Last error: {campaign.last_error}
          </div>
        )}
      </div>

      {/* Live Delivery Logs */}
      {recipients.length > 0 && (
        <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-gray-500 mb-2">
            Live Delivery Log ({recipients.length})
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-gray-100 dark:divide-gray-800/70 border border-gray-100 dark:border-gray-800 rounded-xl">
            {recipients.map((r) => (
              <div key={r.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0 flex items-center gap-2">
                  {r.status === 'sent' ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  ) : r.status === 'failed' ? (
                    <AlertCircle className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                  ) : (
                    <Clock className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="font-semibold text-gray-900 dark:text-white truncate">{r.email}</div>
                    {r.error_message && (
                      <div className="text-[10.5px] text-rose-500 truncate">{r.error_message}</div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {r.provider_used && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-gray-800 text-[10px] font-bold uppercase text-gray-600 dark:text-gray-300">
                      {r.provider_used}
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                      r.status === 'sent'
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : r.status === 'failed'
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300'
                          : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
