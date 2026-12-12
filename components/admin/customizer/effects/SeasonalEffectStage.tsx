'use client';

import { useState } from 'react';
import { SeasonalEffectCanvas } from '@/components/store/effects/SeasonalEffectCanvas';
import type { SeasonalEngineStats } from '@/lib/effects/engine';
import { getEffectDefinition } from '@/lib/effects/registry';
import type { SeasonalEffectId, SeasonalEffectSettings } from '@/lib/effects/types';

export interface SeasonalEffectStageProps {
  effectId: SeasonalEffectId | null;
  settings: SeasonalEffectSettings;
  autoLite: boolean;
  className?: string;
}

/**
 * Admin stage preview. Uses the exact same engine as the storefront and shows
 * the selected effect even when disabled/scheduled — it is a test surface.
 */
export function SeasonalEffectStage({ effectId, settings, autoLite, className = '' }: SeasonalEffectStageProps) {
  const [stats, setStats] = useState<SeasonalEngineStats | null>(null);

  if (!effectId) {
    return (
      <div
        className={`seasonal-effect-stage flex h-[220px] items-center justify-center rounded-xl border border-dashed border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-white/5 ${className}`}
      >
        <p className="px-6 text-center text-[11px] font-semibold text-gray-500 dark:text-gray-400">
          Pick an effect below to preview it here and on the storefront.
        </p>
      </div>
    );
  }

  const definition = getEffectDefinition(effectId);

  return (
    <div
      className={`seasonal-effect-stage h-[220px] rounded-xl border border-gray-200 dark:border-gray-800 ${className}`}
      style={{ background: definition.background }}
    >
      <SeasonalEffectCanvas
        effectId={effectId}
        density={settings.density}
        speed={settings.speed}
        size={settings.size}
        opacity={settings.opacity}
        autoLite={autoLite}
        className="seasonal-effect-stage__canvas"
        onStats={setStats}
      />
      <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2 text-[10px] font-bold text-white/90">
        <span className="rounded-md bg-black/35 px-1.5 py-0.5">{definition.name}</span>
        {stats && (
          <span className="rounded-md bg-black/35 px-1.5 py-0.5">
            {stats.fps} fps · {stats.particles} particles
            {stats.litePercent < 100 ? ` · lite ${stats.litePercent}%` : ''}
          </span>
        )}
      </div>
    </div>
  );
}
