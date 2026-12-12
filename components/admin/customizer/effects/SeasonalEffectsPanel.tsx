'use client';

import { useMemo } from 'react';
import type { StoreSettings } from '@/lib/types';
import { ToggleControl } from '@/components/admin/customizer/controls';
import { normalizeSeasonalEffectsConfig } from '@/lib/effects/config';
import { patchEffect, resetEffect, selectEffect, setMasterEnabled } from '@/lib/effects/configActions';
import { getEffectDefinition } from '@/lib/effects/registry';
import { evaluateSchedule } from '@/lib/effects/schedule';
import type { SeasonalEffectId, SeasonalEffectSettings, SeasonalEffectsConfig } from '@/lib/effects/types';
import { useScheduleNow } from '@/components/store/effects/hooks/useScheduleNow';
import { SeasonalEffectControls } from './SeasonalEffectControls';
import { SeasonalEffectStage } from './SeasonalEffectStage';

export interface SeasonalEffectsPanelProps {
  settings: StoreSettings;
  onUpdateSettings: (updates: Partial<StoreSettings>) => void;
}

/**
 * Customizer → Seasonal Effects. Writes into the normal settings draft, so the
 * existing Save Layout flow persists it and purges caches (no new pipeline).
 */
export function SeasonalEffectsPanel({ settings, onUpdateSettings }: SeasonalEffectsPanelProps) {
  const config = useMemo(() => normalizeSeasonalEffectsConfig(settings.seasonal_effects), [settings.seasonal_effects]);
  const now = useScheduleNow();

  const commit = (next: SeasonalEffectsConfig) => onUpdateSettings({ seasonal_effects: next });

  const activeId = config.active_effect;
  const activeSettings: SeasonalEffectSettings | null = activeId ? config.effects[activeId] : null;
  const liveNow = now !== null && activeId && activeSettings
    ? config.master_enabled &&
      activeSettings.enabled &&
      evaluateSchedule(activeSettings.start_at, activeSettings.end_at, now).active
    : false;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] px-4 py-2">
        <ToggleControl
          label="Master switch"
          help="Off = no effect anywhere on the storefront. Nothing is loaded or drawn."
          value={config.master_enabled}
          onChange={(value) => commit(setMasterEnabled(config, value))}
        />
        <ToggleControl
          label="Auto lite mode"
          help="Drops particles when FPS stays below 48 and recovers above 57."
          value={config.auto_lite}
          onChange={(value) => commit({ ...config, auto_lite: value })}
        />
      </div>

      <div className="space-y-2">
        <SeasonalEffectStage effectId={activeId} settings={activeSettings ?? config.effects.snow} autoLite={config.auto_lite} />
        <p className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
          {!config.master_enabled
            ? 'Master switch is off — the storefront renders nothing.'
            : liveNow
              ? `${getEffectDefinition(activeId as SeasonalEffectId).name} is live on the storefront.`
              : activeSettings?.enabled
                ? 'Enabled, but outside the schedule window (or not yet started).'
                : 'No effect is enabled — the storefront renders nothing.'}
        </p>
      </div>

      {activeId && activeSettings && (
        <SeasonalEffectControls
          config={config}
          effectId={activeId}
          now={now}
          onPatch={(id, patch) => commit(patchEffect(config, id, patch))}
          onReset={(id) => commit(resetEffect(config, id))}
        />
      )}

      <div className="rounded-2xl border border-dashed border-gray-200 dark:border-gray-800 p-4">
        <p className="text-[10px] font-semibold text-gray-500 dark:text-gray-400 leading-relaxed">
          Pick a different effect in the left list. Changes are drafted here and published with{' '}
          <strong className="text-gray-700 dark:text-gray-200">Save Layout</strong>, which also purges the edge cache
          so the storefront updates immediately.
        </p>
        {activeId && (
          <button
            type="button"
            onClick={() => commit(selectEffect(config, activeId))}
            className="mt-2 text-[10px] font-bold text-[#e94560] underline underline-offset-2 cursor-pointer"
          >
            Re-enable {getEffectDefinition(activeId).name}
          </button>
        )}
      </div>
    </div>
  );
}
