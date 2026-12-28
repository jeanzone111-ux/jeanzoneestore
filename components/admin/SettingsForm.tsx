'use client';

import React, { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { StoreSettings } from '@/lib/types';
import { useAdminTab } from '@/lib/hooks/useAdminTab';

import {
  SettingsTabBar,
  SettingsSaveBar,
  TabId,
  useSettingsFormState,
  SettingsFormTabRenderer,
} from './settings-form';

interface SettingsFormProps {
  initialSettings: StoreSettings;
  posSyncInitial?: { pos_sync_url: string | null; pos_sync_secret: string | null; estore_secret: string | null; enabled: boolean };
  storeSyncUrl?: string;
}

export default function SettingsForm({ initialSettings, posSyncInitial, storeSyncUrl }: SettingsFormProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useAdminTab<TabId>('general');

  // Redirect deprecated size_guides tab to general
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'size_guides') {
        router.replace('/admin/settings', { scroll: false });
      }
    }
  }, [router]);

  const s = useSettingsFormState({ initialSettings });

  return (
    <form onSubmit={s.handleSubmit} className="w-full max-w-full space-y-6 pb-36 sm:pb-20">
      <SettingsTabBar activeTab={activeTab} setActiveTab={setActiveTab} metaSyncEnabled={s.metaSyncEnabled} />

      <SettingsFormTabRenderer activeTab={activeTab} s={s} posSyncInitial={posSyncInitial} storeSyncUrl={storeSyncUrl} />

      <SettingsSaveBar
        activeTab={activeTab}
        isSubmitting={s.isSubmitting}
        isPurging={s.isPurging}
        isBusy={s.isBusy}
        onPurgeCache={s.handlePurgeCache}
      />
    </form>
  );
}
