'use client';

import { useEffect, useRef } from 'react';
import type { SeasonalEffectId } from '@/lib/effects/types';
import type { SeasonalEffectEngine, SeasonalEngineConfig, SeasonalEngineStats } from '@/lib/effects/engine';

export interface SeasonalEffectCanvasProps {
  effectId: SeasonalEffectId;
  density: number;
  speed: number;
  size: number;
  opacity: number;
  autoLite: boolean;
  className?: string;
  onStats?: (stats: SeasonalEngineStats) => void;
  /**
   * Changes whenever the route changes. The overlay survives navigation (it
   * lives in the layout), so the engine re-measures instead of keeping a stale
   * viewport size.
   */
  refreshKey?: string;
}

/**
 * Canvas host for the shared engine. The engine module is loaded lazily so the
 * storefront never ships/parses it unless an effect is actually rendered.
 */
export function SeasonalEffectCanvas({
  effectId,
  density,
  speed,
  size,
  opacity,
  autoLite,
  className,
  onStats,
  refreshKey,
}: SeasonalEffectCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SeasonalEffectEngine | null>(null);
  const statsRef = useRef<((stats: SeasonalEngineStats) => void) | undefined>(undefined);
  const configRef = useRef<SeasonalEngineConfig>({ effectId, density, speed, size, opacity, autoLite });

  // Publish callbacks before the mount effect runs.
  useEffect(() => {
    statsRef.current = onStats;
  }, [onStats]);

  // Live control updates — no remount, no flicker.
  useEffect(() => {
    configRef.current = { effectId, density, speed, size, opacity, autoLite };
    engineRef.current?.setConfig({ density, speed, size, opacity, autoLite });
  }, [effectId, density, speed, size, opacity, autoLite]);

  // Route changes / hydration: re-measure the viewport and keep the pool.
  useEffect(() => {
    engineRef.current?.refresh();
  }, [refreshKey]);

  // Mount / remount per effect → zero leftover particles when switching.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;

    let engine: SeasonalEffectEngine | null = null;

    void import('@/lib/effects/engine')
      .then(({ SeasonalEffectEngine: Engine }) => {
        if (cancelled) return;
        try {
          engine = new Engine(canvas, { ...configRef.current, effectId }, (stats) => statsRef.current?.(stats));
          engineRef.current = engine;
          engine.start();
        } catch (err) {
          // Never let a decorative overlay break the storefront on weak devices.
          try {
            engine?.destroy();
          } catch {
            // ignore cleanup errors
          }
          engine = null;
          engineRef.current = null;
          console.warn('[SeasonalEffectCanvas] Engine init failed:', err);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.warn('[SeasonalEffectCanvas] Engine load failed:', err);
      });

    return () => {
      cancelled = true;
      try {
        engineRef.current?.destroy();
      } catch {
        // ignore cleanup errors
      }
      engineRef.current = null;
      engine = null;
    };
    // Mount once per effect id — control changes are applied by setConfig above.
  }, [effectId]);

  return <canvas ref={canvasRef} aria-hidden="true" className={className} />;
}
