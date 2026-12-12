'use client';

import { SEASONAL_EFFECT_LIST } from '@/lib/effects/registry';
import type { SeasonalEffectGroup, SeasonalEffectId, SeasonalEffectsConfig } from '@/lib/effects/types';
import { evaluateSchedule } from '@/lib/effects/schedule';

export interface SeasonalEffectPickerProps {
  config: SeasonalEffectsConfig;
  onSelect: (id: SeasonalEffectId) => void;
  now: number | null;
}

const GROUPS: Array<{ key: SeasonalEffectGroup; label: string }> = [
  { key: 'season', label: 'Seasons' },
  { key: 'event', label: 'Events' },
];

/** Grouped effect list used by the customizer sidebar. */
export function SeasonalEffectPicker({ config, onSelect, now }: SeasonalEffectPickerProps) {
  return (
    <div className="space-y-5">
      <div className="p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-gray-200 dark:border-gray-800">
        <h4 className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider mb-2">
          Seasonal Effects
        </h4>
        <p className="text-[10px] text-gray-500 dark:text-gray-400 font-semibold leading-relaxed">
          One effect is active at a time. Selecting an effect turns it on; the master switch in the panel turns the
          whole system off for the storefront.
        </p>
      </div>

      {GROUPS.map((group) => (
        <div key={group.key} className="space-y-2">
          <span className="text-[10px] font-bold text-gray-400 dark:text-gray-500 uppercase tracking-widest block">
            {group.label}
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            {SEASONAL_EFFECT_LIST.filter((effect) => effect.group === group.key).map((effect) => {
              const settings = config.effects[effect.id];
              const isActive = config.active_effect === effect.id;
              const live = now !== null && isActive && settings.enabled && config.master_enabled
                ? evaluateSchedule(settings.start_at, settings.end_at, now).active
                : false;
              return (
                <button
                  key={effect.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onSelect(effect.id)}
                  className={`flex min-h-[44px] items-center justify-between gap-1 rounded-xl border px-2.5 py-2 text-left text-[11px] font-bold transition-all cursor-pointer ${
                    isActive
                      ? 'border-[#e94560] bg-[#e94560]/5 dark:bg-[#e94560]/10 text-gray-900 dark:text-white shadow-sm'
                      : 'border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-gray-700'
                  }`}
                >
                  <span className="truncate">{effect.name}</span>
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      live ? 'bg-green-500' : isActive ? 'bg-amber-400' : settings.enabled ? 'bg-blue-400' : 'bg-gray-300 dark:bg-gray-600'
                    }`}
                    title={live ? 'Live now' : isActive ? 'Selected' : settings.enabled ? 'Enabled' : 'Off'}
                  />
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
