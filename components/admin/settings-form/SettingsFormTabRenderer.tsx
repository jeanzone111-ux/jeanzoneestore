'use client';

import React from 'react';
import { TabId } from './index';
import { SettingsTabRendererCore } from './SettingsTabRendererCore';
import { SettingsTabRendererAdvanced } from './SettingsTabRendererAdvanced';
import type { useSettingsFormState } from './hooks/useSettingsFormState';
import PosSyncConfigCard from '@/components/admin/settings/PosSyncConfigCard';

type SettingsFormState = ReturnType<typeof useSettingsFormState>;

interface SettingsFormTabRendererProps {
  activeTab: TabId;
  s: SettingsFormState;
  posSyncInitial?: { pos_sync_url: string | null; pos_sync_secret: string | null; estore_secret: string | null; enabled: boolean };
  storeSyncUrl?: string;
}

export function SettingsFormTabRenderer({ activeTab, s, posSyncInitial, storeSyncUrl }: SettingsFormTabRendererProps) {
  if (activeTab === 'pos-sync') {
    return (
      <div className="max-w-xl">
        <PosSyncConfigCard
          initial={posSyncInitial || { pos_sync_url: null, pos_sync_secret: null, estore_secret: null, enabled: false }}
          storeSyncUrl={storeSyncUrl || ''}
        />
      </div>
    );
  }
  const coreTab = SettingsTabRendererCore({ activeTab, s });
  if (coreTab) return coreTab;

  return <SettingsTabRendererAdvanced activeTab={activeTab} s={s} />;
}
