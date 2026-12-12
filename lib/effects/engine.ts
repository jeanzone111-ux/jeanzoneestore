/**
 * Seasonal effect engine — ONE shared engine for the storefront and every
 * preview. Framework-free; the React layer only mounts a canvas and calls
 * start/stop/destroy/refresh.
 *
 * Performance rules (see AGENTS task contract):
 *  • one canvas, pre-rendered sprites, pixel ratio 1
 *  • ≤ 80 particles (fireworks ≤ 220 sparks)
 *  • time-based motion with clamped delta (60Hz / 120Hz parity)
 *  • auto-lite: measure FPS every 30 frames, drop 20% per block < 48 FPS
 *    (floor 35%), recover +5% per block > 57 FPS
 *  • pause when the tab is hidden or the canvas leaves the viewport
 *
 * Sizing rules (root-cause fix for the "particles on the left edge" bug):
 *  • the canvas is measured FIRST; no particle is created without a real
 *    width/height (> 0)
 *  • the initial pool is stratified across the full width and pre-rolled one
 *    screen so the whole viewport is covered from the first frame
 *  • respawns always use the shared spawn function → full width, entering from
 *    the top (falling effects) or the bottom (rising effects)
 *  • resize/zoom/orientation rescales existing particles proportionally
 *    instead of re-clumping or resetting them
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

  /** 0 until a real viewport measurement succeeds. */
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
  private readonly pageShowHandler: (event: PageTransitionEvent) => void;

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
      if (document.hidden) {
        this.pause();
        return;
      }
      // Returning from a hidden tab: re-measure (mobile address bar can change
      // the viewport) and make sure the pool exists.
      this.refresh();
    };

    this.pageShowHandler = (event) => {
      // Back/forward cache restore: the canvas may be stale.
      if (event.persisted) this.refresh();
    };

    // Measure before building the pool so particles never spawn against 0/300.
    this.buildSprites();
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
      this.buildSprites();
      this.sparks = [];
      this.particles = [];
      this.nextBurstIn = 0;
      this.multiplier = 1;
      this.resize();
    } else {
      this.syncPool();
    }

    if (!merged.autoLite) this.multiplier = 1;
  }

  /** Re-measure the viewport and restart (hydration / navigation / bfcache). */
  refresh(): void {
    if (this.resize()) this.start();
  }

  start(): void {
    if (this.running || !this.visible) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.width <= 0 || this.height <= 0) return;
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
    if (typeof window !== 'undefined') {
      window.removeEventListener('pageshow', this.pageShowHandler);
    }
    this.particles = [];
    this.sparks = [];
    this.clear();
  }

  // ── sizing ───────────────────────────────────────────────────────────────

  /**
   * Real viewport measurement. Never returns a made-up fallback: when nothing
   * has layout yet it returns 0 and the pool creation is deferred.
   */
  private measure(): { width: number; height: number } {
    let width = this.canvas.clientWidth;
    let height = this.canvas.clientHeight;

    if (!width || !height) {
      const parent = this.canvas.parentElement;
      width = width || parent?.clientWidth || 0;
      height = height || parent?.clientHeight || 0;
    }
    if ((!width || !height) && typeof window !== 'undefined') {
      width = width || window.innerWidth;
      height = height || window.innerHeight;
    }

    return { width: Math.max(0, Math.round(width)), height: Math.max(0, Math.round(height)) };
  }

  /** Apply the measured size. Returns false while the size is still unknown. */
  private resize(): boolean {
    const { width, height } = this.measure();
    if (width <= 0 || height <= 0) return false;

    const unchanged =
      width === this.width && height === this.height && this.canvas.width === width && this.canvas.height === height;
    if (unchanged) {
      if (this.definition.motion !== 'fireworks') this.syncPool();
      return true;
    }

    const previousWidth = this.width;
    const previousHeight = this.height;

    this.width = width;
    this.height = height;
    this.canvas.width = width;
    this.canvas.height = height;

    if (previousWidth > 0 && previousHeight > 0) {
      this.rescale(previousWidth, previousHeight);
    }

    this.clear();
    if (this.definition.motion !== 'fireworks') this.syncPool();
    return true;
  }

  /** Keep particles where they are relative to the viewport — never re-clump. */
  private rescale(previousWidth: number, previousHeight: number): void {
    const scaleX = this.width / previousWidth;
    const scaleY = this.height / previousHeight;
    if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;

    for (const particle of this.particles) {
      particle.x *= scaleX;
      particle.y *= scaleY;
    }
    for (const spark of this.sparks) {
      spark.x *= scaleX;
      spark.y *= scaleY;
    }
  }

  // ── pool ─────────────────────────────────────────────────────────────────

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
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', this.pageShowHandler);
    }
  }

  private clear(): void {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.ctx.globalAlpha = 1;
  }

  private buildSprites(): void {
    this.sprites = this.definition.sprites.length > 0 ? buildSprites(this.definition.sprites) : [];
    this.moon = this.definition.moon ? buildMoonSprite() : null;
  }

  private targetCount(): number {
    return Math.min(MAX_PARTICLES, Math.max(0, Math.round(this.config.density)));
  }

  /** Margin outside the viewport used for staggered entry/exit. */
  private margin(): number {
    return Math.max(8, this.definition.baseSize * 2);
  }

  private syncPool(): void {
    if (this.definition.motion === 'fireworks') {
      this.particles = [];
      return;
    }
    // No size → no pool. The next resize/refresh creates it.
    if (this.width <= 0 || this.height <= 0) return;

    const target = this.targetCount();
    // Only a genuinely empty pool uses the initial (warm-up) distribution.
    // Density increases afterwards enter from outside the viewport.
    const initialFill = this.particles.length === 0;

    while (this.particles.length < target) {
      this.particles.push(this.createParticle(initialFill, this.particles.length, target));
    }
    if (this.particles.length > target) this.particles.length = target;
  }

  private emptyParticle(): Particle {
    return { x: 0, y: 0, s: 1, vy: 1, vx: 0, p: 0, r: 0, vr: 0, a: 1, k: 0, f: 0.02 };
  }

  private createParticle(initial: boolean, index: number, count: number): Particle {
    return this.spawn(this.emptyParticle(), initial, index, count);
  }

  /**
   * The ONE spawn function — used by the initial pool, respawns and density
   * increases. Full width always; outside the viewport on the motion side.
   */
  private spawn(particle: Particle, initial: boolean, index: number, count: number): Particle {
    const definition = this.definition;
    const [minVy, maxVy] = definition.vy;
    const vy = minVy + Math.random() * (maxVy - minVy);
    const margin = this.margin();
    const slots = Math.max(1, count);

    // Stratified on the initial fill (uniform coverage, no clumps); purely
    // random afterwards.
    const fraction = (index + Math.random()) / slots;

    particle.x = initial ? fraction * this.width : Math.random() * this.width;

    if (definition.motion === 'twinkle') {
      particle.y = initial ? fraction * this.height : Math.random() * this.height;
    } else if (definition.motion === 'rise') {
      particle.y = initial
        ? this.height - fraction * this.height
        : this.height + margin + Math.random() * margin * 2;
    } else {
      // Warm-up: one screen of pre-roll so the viewport is covered from the
      // first frame, while respawns enter from above the top edge.
      particle.y = initial
        ? fraction * this.height - margin
        : -margin - Math.random() * margin * 2;
    }

    particle.s = 0.7 + Math.random() * 0.5;
    particle.vy = vy;
    particle.vx = definition.vx ? -vy * definition.vx : 0;
    particle.p = Math.random() * 6.28;
    particle.r = Math.random() * 6.28;
    particle.vr = (Math.random() - 0.5) * 2 * definition.rotate;
    particle.a = 0.85 + Math.random() * 0.15;
    particle.k = Math.floor(Math.random() * Math.max(1, definition.sprites.length));
    particle.f = 0.02 + Math.random() * 0.03;
    return particle;
  }

  // ── frame loop ───────────────────────────────────────────────────────────

  private readonly loop = (time: number): void => {
    if (!this.running) return;
    if (typeof document !== 'undefined' && document.hidden) {
      this.pause();
      return;
    }

    const raw = time - this.lastTime;
    this.lastTime = time;
    // Clamp both ends: a negative first delta (rAF timestamp older than the
    // start() clock) must never rewind motion or delay the first burst.
    const delta = Math.min(Math.max(raw / 16.67, 0), 3);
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
    const margin = this.margin();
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

        // Leaving the viewport (vertically or horizontally) goes through the
        // same spawn function, so every respawn is full-width + top/bottom.
        const leftViewport = particle.y > this.height + margin || particle.y < -margin;
        const leftSides = particle.x < -margin || particle.x > this.width + margin;
        if (leftViewport || leftSides) {
          this.spawn(particle, false, 0, this.particles.length);
        }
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
