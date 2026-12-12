/**
 * Seasonal effect engine — ONE shared engine for the storefront and every
 * preview. Framework-free; the React layer only mounts a canvas and calls
 * start/stop/destroy.
 *
 * Performance rules (see AGENTS task contract):
 *  • one canvas, pre-rendered sprites, pixel ratio 1
 *  • ≤ 80 particles (fireworks ≤ 220 sparks)
 *  • time-based motion with clamped delta (60Hz / 120Hz parity)
 *  • auto-lite: measure FPS every 30 frames, drop 20% per block < 48 FPS
 *    (floor 35%), recover +5% per block > 57 FPS
 *  • pause when the tab is hidden or the canvas leaves the viewport
 */

import { getEffectDefinition, type SeasonalEffectDefinition } from './registry';
import { buildMoonSprite, buildSprites } from './sprites';
import type { SeasonalEffectId } from './types';

export interface SeasonalEngineConfig {
  effectId: SeasonalEffectId;
  density: number;
  speed: number;
  size: number;
  opacity: number;
  autoLite: boolean;
}

export interface SeasonalEngineStats {
  fps: number;
  particles: number;
  /** 100 = full density, < 100 = auto-lite reduced. */
  litePercent: number;
}

interface Particle {
  x: number;
  y: number;
  s: number;
  vy: number;
  vx: number;
  p: number;
  r: number;
  vr: number;
  a: number;
  k: number;
  f: number;
}

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  l: number;
  c: string;
}

const FIREWORK_COLORS = ['#ff6b6b', '#ffd166', '#6bcb77', '#4d96ff', '#ff9ff3', '#ffffff'];
const MAX_SPARKS = 220;
const MAX_PARTICLES = 80;

export class SeasonalEffectEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly onStats?: (stats: SeasonalEngineStats) => void;

  private config: SeasonalEngineConfig;
  private definition: SeasonalEffectDefinition;
  private sprites: HTMLCanvasElement[] = [];
  private moon: HTMLCanvasElement | null = null;

  private particles: Particle[] = [];
  private sparks: Spark[] = [];
  private nextBurstIn = 0;

  private width = 0;
  private height = 0;

  private rafId: number | null = null;
  private running = false;
  private lastTime = 0;
  private frameCount = 0;
  private frameAccum = 0;
  private multiplier = 1;
  private visible = true;

  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private readonly visibilityHandler: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    config: SeasonalEngineConfig,
    onStats?: (stats: SeasonalEngineStats) => void
  ) {
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');

    this.canvas = canvas;
    this.ctx = ctx;
    this.config = { ...config };
    this.onStats = onStats;
    this.definition = getEffectDefinition(config.effectId);

    this.visibilityHandler = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) this.pause();
      else if (this.visible) this.start();
    };

    this.rebuildEffect();
    this.resize();
    this.observe();
  }

  /** Update controls without remounting the canvas (no flicker). */
  setConfig(next: Partial<SeasonalEngineConfig>): void {
    const merged: SeasonalEngineConfig = { ...this.config, ...next };
    const effectChanged = merged.effectId !== this.config.effectId;
    this.config = merged;

    if (effectChanged) {
      this.definition = getEffectDefinition(merged.effectId);
      this.rebuildEffect();
      this.resize();
    } else {
      this.syncPool();
    }

    if (!merged.autoLite) this.multiplier = 1;
  }

  start(): void {
    if (this.running || !this.visible) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    this.running = true;
    this.lastTime = performance.now();
    this.frameCount = 0;
    this.frameAccum = 0;
    this.rafId = requestAnimationFrame(this.loop);
  }

  pause(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.running = false;
  }

  stop(): void {
    this.pause();
    this.clear();
  }

  destroy(): void {
    this.pause();
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    this.resizeObserver = null;
    this.intersectionObserver = null;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    this.particles = [];
    this.sparks = [];
    this.clear();
  }

  // ── internals ────────────────────────────────────────────────────────────

  private observe(): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(this.canvas);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver((entries) => {
        this.visible = entries[0]?.isIntersecting ?? true;
        if (this.visible) this.start();
        else this.pause();
      });
      this.intersectionObserver.observe(this.canvas);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  private resize(): void {
    const width = Math.max(1, Math.round(this.canvas.clientWidth || this.canvas.parentElement?.clientWidth || 300));
    const height = Math.max(1, Math.round(this.canvas.clientHeight || this.canvas.parentElement?.clientHeight || 300));
    if (width === this.width && height === this.height && this.canvas.width === width) return;
    this.width = width;
    this.height = height;
    this.canvas.width = width;
    this.canvas.height = height;
    this.clear();
  }

  private clear(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.ctx.globalAlpha = 1;
  }

  private rebuildEffect(): void {
    this.sprites = this.definition.sprites.length > 0 ? buildSprites(this.definition.sprites) : [];
    this.moon = this.definition.moon ? buildMoonSprite() : null;
    this.particles = [];
    this.sparks = [];
    this.nextBurstIn = 0;
    this.multiplier = 1;
    this.syncPool();
  }

  private targetCount(): number {
    return Math.min(MAX_PARTICLES, Math.max(0, Math.round(this.config.density)));
  }

  private syncPool(): void {
    if (this.definition.motion === 'fireworks') {
      this.particles = [];
      return;
    }
    const target = this.targetCount();
    while (this.particles.length < target) this.particles.push(this.createParticle());
    if (this.particles.length > target) this.particles.length = target;
  }

  private createParticle(): Particle {
    const definition = this.definition;
    const [minVy, maxVy] = definition.vy;
    const vy = minVy + Math.random() * (maxVy - minVy);
    return {
      x: Math.random() * this.width,
      y: Math.random() * this.height,
      s: 0.7 + Math.random() * 0.5,
      vy,
      vx: definition.vx ? -vy * definition.vx : 0,
      p: Math.random() * 6.28,
      r: Math.random() * 6.28,
      vr: (Math.random() - 0.5) * 2 * definition.rotate,
      a: 0.85 + Math.random() * 0.15,
      k: Math.floor(Math.random() * Math.max(1, definition.sprites.length)),
      f: 0.02 + Math.random() * 0.03,
    };
  }

  private readonly loop = (time: number): void => {
    if (!this.running) return;
    if (typeof document !== 'undefined' && document.hidden) {
      this.pause();
      return;
    }

    const raw = time - this.lastTime;
    this.lastTime = time;
    const delta = Math.min(raw / 16.67, 3);
    this.frameAccum += raw;
    this.frameCount++;

    this.draw(delta);

    if (this.frameCount >= 30) {
      const fps = this.frameAccum > 0 ? 30000 / this.frameAccum : 60;
      this.frameCount = 0;
      this.frameAccum = 0;
      if (this.config.autoLite) {
        if (fps < 48 && this.multiplier > 0.35) this.multiplier = Math.max(0.35, this.multiplier * 0.8);
        else if (fps > 57 && this.multiplier < 1) this.multiplier = Math.min(1, this.multiplier + 0.05);
      } else {
        this.multiplier = 1;
      }
      this.onStats?.({
        fps: Math.round(Math.min(fps, 60)),
        particles: this.definition.motion === 'fireworks' ? this.sparks.length : Math.ceil(this.particles.length * this.multiplier),
        litePercent: Math.round(this.multiplier * 100),
      });
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private draw(delta: number): void {
    const { ctx, definition } = this;
    const k = delta * (this.config.speed / 3);
    const sizeScale = this.config.size / 3;
    const opacity = this.config.opacity / 100;

    this.clear();

    if (definition.motion === 'fireworks') {
      this.drawFireworks(k, sizeScale, opacity);
      return;
    }

    const activeCount = Math.min(this.particles.length, Math.ceil(this.particles.length * this.multiplier));
    const margin = definition.baseSize * 2;
    const rotates = definition.rotate !== 0 || definition.wobble !== 0;

    for (let i = 0; i < activeCount; i++) {
      const particle = this.particles[i];
      let alpha = particle.a;

      if (definition.motion === 'twinkle') {
        particle.p += particle.f * k;
        alpha = 0.3 + 0.7 * (0.5 + 0.5 * Math.sin(particle.p));
      } else {
        particle.p += 0.03 * k;
        const drift = Math.sin(particle.p) * definition.sway * 0.5 * k;
        if (definition.motion === 'fall') particle.y += particle.vy * k;
        else particle.y -= particle.vy * k;

        particle.x += particle.vx * k + drift;
        particle.r += particle.vr * k;

        if (particle.y > this.height + margin) {
          particle.y = -margin;
          particle.x = Math.random() * this.width;
        } else if (particle.y < -margin) {
          particle.y = this.height + margin;
          particle.x = Math.random() * this.width;
        }
        if (particle.x < -margin) particle.x = this.width + margin;
        else if (particle.x > this.width + margin) particle.x = -margin;
      }

      const drawSize = definition.baseSize * sizeScale * particle.s;
      const sprite = this.sprites[particle.k];
      if (!sprite) continue;

      ctx.globalAlpha = alpha * opacity;
      if (rotates) {
        ctx.setTransform(1, 0, 0, 1, particle.x, particle.y);
        ctx.rotate(definition.wobble ? Math.sin(particle.p) * definition.wobble : particle.r);
        ctx.drawImage(sprite, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      } else {
        ctx.drawImage(sprite, particle.x - drawSize / 2, particle.y - drawSize / 2, drawSize, drawSize);
      }
    }

    ctx.globalAlpha = 1;

    if (this.moon && this.definition.moon) {
      ctx.globalAlpha = opacity;
      ctx.drawImage(this.moon, this.width - 60, 20, 38, 38);
      ctx.globalAlpha = 1;
    }
  }

  private drawFireworks(k: number, sizeScale: number, opacity: number): void {
    const { ctx } = this;
    this.nextBurstIn -= k;

    if (this.nextBurstIn <= 0) {
      this.nextBurstIn = Math.max(25, 55 / (this.config.speed / 3));
      const bx = this.width * (0.2 + Math.random() * 0.6);
      const by = this.height * (0.15 + Math.random() * 0.35);
      const color = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
      const count = Math.ceil(this.config.density * this.multiplier);
      for (let i = 0; i < count && this.sparks.length < MAX_SPARKS; i++) {
        const angle = Math.random() * 6.283;
        const speed = 0.8 + Math.random() * 2.2;
        this.sparks.push({
          x: bx,
          y: by,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          l: 1,
          c: color,
        });
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i];
      spark.x += spark.vx * k;
      spark.y += spark.vy * k;
      spark.vy += 0.04 * k;
      spark.vx *= 0.99;
      spark.l -= 0.014 * k;
      if (spark.l <= 0) {
        this.sparks[i] = this.sparks[this.sparks.length - 1];
        this.sparks.pop();
        continue;
      }
      ctx.globalAlpha = spark.l * opacity;
      ctx.fillStyle = spark.c;
      const z = 3 * sizeScale;
      ctx.fillRect(spark.x - z / 2, spark.y - z / 2, z, z);
    }

    ctx.globalAlpha = 1;
  }
}
