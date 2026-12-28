'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/common/Button';
import ToggleSwitch from '@/components/common/ToggleSwitch';
import { savePosSyncConfig } from '@/lib/services/inventory/pos-sync-actions';

interface Props {
  initial: {
    pos_sync_url: string | null;
    pos_sync_secret: string | null;
    estore_secret: string | null;
    enabled: boolean;
  };
  storeSyncUrl?: string;
}

export default function PosSyncConfigCard({ initial }: Props) {
  const [posUrl, setPosUrl] = useState(initial.pos_sync_url || '');
  const [posSecret, setPosSecret] = useState(initial.pos_sync_secret || '');
  const [enabled, setEnabled] = useState(Boolean(initial.enabled));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const persist = async (nextEnabled: boolean) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await savePosSyncConfig({
        posSyncUrl: posUrl,
        posSyncSecret: posSecret,
        estoreSecret: initial.estore_secret || '',
        enabled: nextEnabled,
      });
      if (!res.ok) {
        setEnabled(!nextEnabled);
        const errText = res.error || 'Save failed';
        setMessage({ type: 'error', text: errText });
        toast.error(errText);
        return;
      }
      setEnabled(Boolean(res.config?.enabled));
      const okText = nextEnabled ? 'POS product sync enabled.' : 'POS product sync disabled.';
      setMessage({ type: 'ok', text: okText });
      toast.success(okText);
    } catch (err) {
      setEnabled(!nextEnabled);
      const errText = err instanceof Error ? err.message : 'Save failed';
      setMessage({ type: 'error', text: errText });
      toast.error(errText);
    } finally {
      setBusy(false);
    }
  };

  const onToggleEnabled = () => {
    if (busy) return;
    const next = !enabled;
    setEnabled(next);
    void persist(next);
  };

  return (
    <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 sm:p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-gray-900 dark:text-white">POS Product Sync</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            One-way Store → POS products &amp; variants sync. Off = 100% independent store. Run full sync &amp; view progress inside POS Settings.
          </p>
        </div>
        <ToggleSwitch
          checked={enabled}
          onChange={onToggleEnabled}
          isLoading={busy}
          disabled={busy}
          ariaLabel="Enable POS product sync"
        />
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 p-3 space-y-2.5">
        <div className="text-xs font-semibold text-gray-700 dark:text-gray-200">
          Paste from POS → Settings → Cloud Sync
        </div>
        <label className="block text-[11px] text-gray-500">
          POS Sync URL
          <input
            value={posUrl}
            onChange={(e) => setPosUrl(e.target.value)}
            placeholder="https://<pos-ref>.supabase.co/functions/v1/store-sync"
            className="mt-1 w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent px-3 py-2 text-xs text-gray-900 dark:text-white"
            autoComplete="off"
          />
        </label>
        <label className="block text-[11px] text-gray-500">
          POS Sync Secret
          <input
            value={posSecret}
            onChange={(e) => setPosSecret(e.target.value)}
            placeholder="Paste POS sync secret"
            className="mt-1 w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-transparent px-3 py-2 text-xs font-mono text-gray-900 dark:text-white"
            autoComplete="off"
          />
        </label>
      </div>

      {message && (
        <div
          className={`rounded-lg px-3 py-2 text-xs ${
            message.type === 'ok'
              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
              : 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300'
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="flex justify-end">
        <Button
          type="button"
          isLoading={busy}
          disabled={busy}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); void persist(enabled); }}
        >
          Save POS Sync
        </Button>
      </div>
    </div>
  );
}
