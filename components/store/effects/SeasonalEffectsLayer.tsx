'use client';

import { useEffect, useMemo, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { normalizeSeasonalEffectsConfig } from '@/lib/effects/config';
import { resolveLiveEffect } from '@/lib/effects/status';
import { detectDeviceCapability } from '@/lib/device/capability';
import { SeasonalEffectCanvas } from './SeasonalEffectCanvas';
import { useScheduleNow } from './hooks/useScheduleNow';
import { usePrefersReducedMotion } from './hooks/usePrefersReducedMotion';
import './seasonal-effects.css';

export interface SeasonalEffectsLayerProps {
  /** Raw `store_settings.seasonal_effects` value (JSONB). */
  config?: unknown;
  /**
   * Customizer live preview only: ignore start/end schedule so the admin can
   * always test the selected effect. Master switch and per-effect enable still
   * apply, so preview === storefront.
   */
  ignoreSchedule?: boolean;
}

/**
 * Storefront overlay. SSR-safe: renders nothing until the client has resolved
 * the clock, and nothing when no effect is live — the engine is never loaded.
 */
export function SeasonalEffectsLayer({ config, ignoreSchedule = false }: SeasonalEffectsLayerProps) {
  const normalized = useMemo(() => normalizeSeasonalEffectsConfig(config), [config]);
  const now = useScheduleNow();
  const reducedMotion = usePrefersReducedMotion();
  const [lowPowerDevice, setLowPowerDevice] = useState(false);
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    setLowPowerDevice(detectDeviceCapability().lowPower);
  }, []);

  const effectId =
    now === null || reducedMotion || lowPowerDevice
      ? null
      : resolveLiveEffect(normalized, now, ignoreSchedule);
  // Checkout stays distraction-free (and never mounts the engine). The real
  // checkout form lives at /cart?step=checkout (app/(store)/checkout redirects
  // there), so the step query is part of the check.
  const inCheckout = pathname?.startsWith('/checkout') || (pathname === '/cart' && searchParams.get('step') === 'checkout');
  if (!effectId || inCheckout) return null;

  const settings = normalized.effects[effectId];

  return (
    <div className="seasonal-effects-layer" aria-hidden="true">
      <SeasonalEffectCanvas
        effectId={effectId}
        density={settings.density}
        speed={settings.speed}
        size={settings.size}
        opacity={settings.opacity}
        autoLite={normalized.auto_lite}
        className="seasonal-effect-canvas"
        refreshKey={pathname ?? ''}
      />
    </div>
  );
}
