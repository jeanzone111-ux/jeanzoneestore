'use client';

import { SliderControl, ToggleControl } from '@/components/admin/customizer/controls';
import { ScheduleRangeFields } from '@/components/admin/shared/ScheduleRangeFields';
import { SEASONAL_EFFECT_LIMITS } from '@/lib/effects/config';
import { getEffectDefinition } from '@/lib/effects/registry';
import { describeEffectState } from '@/lib/effects/status';
import type { SeasonalEffectId, SeasonalEffectSettings, SeasonalEffectsConfig } from '@/lib/effects/types';
import { RotateCcw } from '@/components/common/Icons';

export interface SeasonalEffectControlsProps {
  config: SeasonalEffectsConfig;
  effectId: SeasonalEffectId;
  now: number | null;
  onPatch: (id: SeasonalEffectId, patch: Partial<SeasonalEffectSettings>) => void;
  onReset: (id: SeasonalEffectId) => void;
}

export function SeasonalEffectControls({ config, effectId, now, onPatch, onReset }: SeasonalEffectControlsProps) {
  const definition = getEffectDefinition(effectId);
  const settings = config.effects[effectId];
  const status = now === null ? null : describeEffectState(config, effectId, now);
  const toneClass =
    status?.tone === 'success'
      ? 'text-green-700 dark:text-green-300 bg-green-50 dark:bg-green-950/30'
      : status?.tone === 'info'
        ? 'text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/30'
        : status?.tone === 'warning'
          ? 'text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30'
          : status?.tone === 'danger'
            ? 'text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/30'
            : 'text-gray-600 dark:text-gray-300 bg-gray-100 dark:bg-white/5';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h4 className="text-sm font-black text-gray-900 dark:text-white truncate">{definition.name}</h4>
          <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-widest">
            {definition.group === 'season' ? 'Season' : 'Event'} effect
          </p>
        </div>
        <button
          type="button"
          onClick={() => onReset(effectId)}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-gray-200 dark:border-gray-700 text-[11px] font-bold text-gray-600 dark:text-gray-300 hover:border-[#e94560] hover:text-[#e94560] transition-colors cursor-pointer"
          title="Reset this effect to its default values"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>

      <div className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-bold ${toneClass}`}>
        <span className="h-1.5 w-1.5 rounded-full bg-current" />
        {status ? status.label : 'Checking status…'}
      </div>

      <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] px-4 py-2">
        <ToggleControl
          label="Effect enabled"
          help="Renders only when the master switch is on and the schedule window is open."
          value={settings.enabled}
          onChange={(value) => onPatch(effectId, { enabled: value })}
        />
        <SliderControl
          label="Density"
          help="Particle count (5–80). Fireworks use this as burst size."
          value={settings.density}
          min={SEASONAL_EFFECT_LIMITS.density.min}
          max={SEASONAL_EFFECT_LIMITS.density.max}
          onChange={(value) => onPatch(effectId, { density: value })}
          unit="pcs"
        />
        <SliderControl
          label="Speed"
          help="Motion speed multiplier (1–10)."
          value={settings.speed}
          min={SEASONAL_EFFECT_LIMITS.speed.min}
          max={SEASONAL_EFFECT_LIMITS.speed.max}
          onChange={(value) => onPatch(effectId, { speed: value })}
        />
        <SliderControl
          label="Size"
          help="Sprite size multiplier (1–6)."
          value={settings.size}
          min={SEASONAL_EFFECT_LIMITS.size.min}
          max={SEASONAL_EFFECT_LIMITS.size.max}
          onChange={(value) => onPatch(effectId, { size: value })}
        />
        <SliderControl
          label="Opacity"
          help="Particle opacity (20–100%)."
          value={settings.opacity}
          min={SEASONAL_EFFECT_LIMITS.opacity.min}
          max={SEASONAL_EFFECT_LIMITS.opacity.max}
          step={5}
          onChange={(value) => onPatch(effectId, { opacity: value })}
          unit="%"
        />
      </div>

      <div className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-[#16162a] p-4 space-y-3">
        <div>
          <h5 className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider">Schedule</h5>
          <p className="text-[10px] font-semibold text-gray-400 dark:text-gray-500 mt-0.5">
            Optional start / end window. The storefront starts and stops on time by itself.
          </p>
        </div>
        <ScheduleRangeFields
          startAt={settings.start_at}
          endAt={settings.end_at}
          now={now}
          onChange={(next) => onPatch(effectId, next)}
        />
      </div>
    </div>
  );
}
