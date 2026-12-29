'use client';

import React from 'react';
import { Save, RefreshCw, Loader2 } from '@/components/common/Icons';

interface SettingsSaveBarProps {
  activeTab: string;
  isSubmitting: boolean;
  isPurging: boolean;
  isBusy?: boolean;
  onPurgeCache: () => void;
}

export function SettingsSaveBar({ activeTab, isSubmitting, isPurging, isBusy = false, onPurgeCache }: SettingsSaveBarProps) {
  const locked = isBusy || isSubmitting || isPurging;
  if (activeTab === 'meta_sync' || activeTab === 'pos-sync' || activeTab === 'ai_assistant') return null;

  return (
    <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:bottom-0 left-0 right-0 z-30 bg-white dark:bg-[#16162a] border-t border-gray-200/90 dark:border-gray-800 px-3 sm:px-6 py-2 sm:py-2.5 shadow-[0_-2px_10px_rgba(0,0,0,0.06)] rounded-t-xl transition-all">
      <div className="flex items-center justify-between gap-3 max-w-full">
        <span className="text-xs text-gray-500 dark:text-gray-400 font-semibold hidden sm:flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse flex-shrink-0" />
          <span>Changes apply to: <span className="text-[var(--color-primary,#C2185B)] font-black capitalize">{activeTab}</span> settings</span>
        </span>
        <div className="flex items-center gap-2.5 ml-auto w-full sm:w-auto justify-end">
        {/* Purge All Cache Button */}
        <button
          type="button"
          disabled={locked}
          aria-busy={isPurging || undefined}
          onClick={onPurgeCache}
          className={`relative overflow-hidden flex items-center justify-center gap-1.5 rounded-xl active:scale-95 px-3.5 min-h-[44px] sm:min-h-[34px] text-xs font-bold shadow-xs transition-all cursor-pointer border disabled:opacity-60 disabled:cursor-not-allowed ${
            isPurging
              ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400'
              : 'border-gray-200 dark:border-gray-700 bg-white dark:bg-[#0f0f1b] text-gray-700 dark:text-gray-300 hover:border-amber-400 dark:hover:border-amber-600 hover:text-amber-600 dark:hover:text-amber-400'
          }`}
        >
          <div className="flex items-center gap-1.5">
            {isPurging ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">{isPurging ? 'Purging...' : 'Purge Cache'}</span>
          </div>
        </button>

        {/* Save Settings Button - Dynamic Theme Color */}
        <button
          type="submit"
          disabled={locked}
          aria-busy={isSubmitting || undefined}
          style={{ backgroundColor: 'var(--color-primary, #C2185B)' }}
          className="relative overflow-hidden flex-1 sm:flex-initial flex items-center justify-center gap-2 rounded-xl active:scale-95 text-white px-5 min-h-[44px] sm:min-h-[34px] text-xs font-bold shadow-sm hover:brightness-110 transition-all cursor-pointer disabled:opacity-75 disabled:cursor-not-allowed"
        >
          {isSubmitting ? (
            <div className="flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
              <span>Saving...</span>
            </div>
          ) : (
            <>
              <Save className="h-3.5 w-3.5 text-white" />
              <span>Save Settings</span>
            </>
          )}
        </button>
      </div>
      </div>
    </div>
  );
}
