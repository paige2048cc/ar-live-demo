import type { Point } from '../../shared/stage.ts';
import type { BreathWind } from './breath-interaction.ts';
import { DUST_COLORS, HAND_FIRE } from './config.ts';
import type { FireGlyphs } from './glyphs.ts';
import { PlumeMotion } from './motion.ts';
import type { PlumeAtlas } from './plume.ts';
import { fingertipVisibility, type HandFlame, type TrackedHand } from './hand-interaction.ts';

interface Spark {
  x: number; y: number; vx: number; vy: number;
  age: number; life: number; size: number; color: number; glyph: number;
}

interface Emitter {
  point: Point;
  carry: number;
  motion: PlumeMotion;
}

export class HandFire {
  private readonly paths = new WeakMap<HandFlame, Emitter>();
  private readonly sparks: Spark[] = [];
  private readonly spare: Spark[] = Array.from({ length: HAND_FIRE.dustLimit }, () =>
    ({ x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 0, size: 0, color: 0, glyph: -1 }));

  constructor(private readonly glyphs: FireGlyphs, private readonly plume: PlumeAtlas) {}

  draw(ctx: CanvasRenderingContext2D, hands: readonly TrackedHand[], now: number, dt: number, alpha: number, emitting: boolean, wind: BreathWind | null): number {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const hand of hands) {
      const flame = hand.flame;
      if (!flame) continue;
      const size = Math.min(53, Math.max(12, flame.span * 0.57));
      const visible = fingertipVisibility(flame, now);
      if (visible > 0) this.source(ctx, flame, size, now, dt, alpha * visible, emitting && visible === 1,
        wind?.flame === flame ? wind : null);
    }
    if (wind) this.drawBreath(ctx, wind, now, alpha);
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i]!;
      spark.age += dt;
      if (spark.age >= spark.life) {
        this.sparks[i] = this.sparks[this.sparks.length - 1]!;
        this.sparks.pop();
        this.spare.push(spark);
        continue;
      }
      spark.vx *= Math.exp(-dt * 2);
      spark.vy -= 54 * dt;
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      ctx.globalAlpha = alpha * (1 - spark.age / spark.life) ** 1.45;
      if (spark.glyph >= 0) this.glyphs.draw(ctx, spark.glyph, spark.x, spark.y, spark.size * 3.1);
      else {
        ctx.fillStyle = DUST_COLORS[spark.color]!;
        ctx.fillRect(spark.x, spark.y, spark.size, spark.size);
      }
    }
    ctx.restore();
    return this.sparks.length;
  }

  private source(ctx: CanvasRenderingContext2D, flame: HandFlame, size: number, now: number,
    dt: number, opacity: number, emitting: boolean, wind: BreathWind | null): void {
    const point = flame.anchor;
    const progress = Math.min(1, (now - flame.litAt) / HAND_FIRE.transferMs);
    if (progress < 1) this.transfer(ctx, flame.origin, point, size, progress, opacity);
    let emitter = this.paths.get(flame);
    if (!emitter) {
      emitter = { point, carry: 0, motion: new PlumeMotion(HAND_FIRE.tipWakeMs) };
      this.paths.set(flame, emitter);
    }
    const dx = point.x - emitter.point.x, dy = point.y - emitter.point.y;
    emitter.point = point;
    const phase = Math.max(0, now - flame.litAt) * 0.00127
      + Math.abs(flame.origin.x * 0.037 + flame.origin.y * 0.019) % 2 + 0.34;
    const heat = flame.heat;
    const gain = opacity * Math.sqrt(heat);
    const height = size * 2.45 * (0.20 + heat * 0.80);
    emitter.motion.update(point, now, height);
    emitter.motion.setWind(wind ? { x: wind.direction.x * height * wind.strength * 0.90,
      y: wind.direction.y * height * wind.strength * 0.39 } : { x: 0, y: 0 });
    this.plume.drawMiniature(ctx, phase, point, size * 1.44 * (0.46 + heat * 0.54), height, emitter.motion, gain);
    this.drawAccents(ctx, point, phase, size, height, emitter.motion, gain);
    if (!emitting || dt <= 0 || opacity <= 0.02) return;
    // Avoid streaks across the frame after a long gap or a sudden tracking jump.
    const path = Math.hypot(dx, dy) < size * 2.8 ? 1 : 0;
    emitter.carry += dt * (31 * heat + (wind?.strength ?? 0) * 24);
    while (emitter.carry >= 1) {
      emitter.carry--;
      const spark = this.spare.pop();
      if (!spark) break;
      const back = Math.random() * path;
      spark.x = point.x - dx * back + (Math.random() - 0.5) * size * 0.28;
      spark.y = point.y - dy * back + (Math.random() - 0.6) * size * 0.25;
      spark.vx = (Math.random() - 0.5) * 34 + Math.max(-40, Math.min(40, dx / dt * 0.15)) * path;
      spark.vy = -14 - Math.random() * 31;
      if (wind) {
        spark.vx += wind.direction.x * wind.strength * 150;
        spark.vy += wind.direction.y * wind.strength * 110;
      }
      spark.age = 0;
      spark.life = 0.28 + Math.random() * 0.36;
      spark.size = Math.min(3.3, Math.max(1.6, size * 0.08));
      spark.color = Math.floor(Math.random() * DUST_COLORS.length);
      spark.glyph = Math.random() < 0.33 ? Math.floor(Math.random() * 8) : -1;
      this.sparks.push(spark);
    }
  }

  private drawBreath(ctx: CanvasRenderingContext2D, wind: BreathWind, now: number, opacity: number): void {
    const reach = Math.min(48, Math.max(12, Math.hypot(
      wind.flame.anchor.x - wind.mouth.x, wind.flame.anchor.y - wind.mouth.y,
    ) * 0.60));
    ctx.fillStyle = '#d6faff';
    for (let i = 0; i < 6; i++) {
      const t = (now * 0.006 + i / 6) % 1;
      const spread = Math.sin(i * 2.4) * (2 + t * 5);
      ctx.globalAlpha = opacity * wind.strength * (1 - t) * 0.62;
      ctx.fillRect(wind.mouth.x + wind.direction.x * reach * t - wind.direction.y * spread,
        wind.mouth.y + wind.direction.y * reach * t + wind.direction.x * spread, 1.6, 1.6);
    }
  }

  private drawAccents(ctx: CanvasRenderingContext2D, point: Point, phase: number,
    size: number, height: number, motion: PlumeMotion, opacity: number): void {
    for (let i = 0; i < 5; i++) {
      const rise = (phase * (1 + i * 0.046) + i * 0.618) % 1;
      const lift = 0.07 + rise * 0.78;
      const offset = motion.offset(Math.min(1, lift / 0.82));
      const lateral = Math.sin(i * 2.9 + rise * 4) * size * 0.21 * (1 + rise * 0.40);
      ctx.globalAlpha = opacity * Math.sin(rise * Math.PI) ** 1.35 * (0.93 - rise * 0.47);
      this.glyphs.draw(ctx, i, point.x + lateral + offset.x, point.y - height * lift + offset.y,
        Math.max(5, Math.min(12, size * 0.23)) * (1 - rise * 0.30));
    }
  }

  private transfer(ctx: CanvasRenderingContext2D, origin: Point, target: Point, size: number, progress: number, alpha: number): void {
    for (let i = 0; i < 12; i++) {
      const t = Math.max(0, Math.min(1, progress * 1.48 - i * 0.045));
      const x = origin.x + (target.x - origin.x) * t;
      const y = origin.y + (target.y - origin.y) * t - Math.sin(t * Math.PI) * size * 0.74;
      ctx.globalAlpha = alpha * Math.sin(t * Math.PI) * (1 - i * 0.044);
      if (i % 3 === 0) this.glyphs.draw(ctx, i, x, y, Math.max(7, size * 0.28));
      else {
        ctx.fillStyle = DUST_COLORS[i % DUST_COLORS.length]!;
        ctx.fillRect(x, y, 2, 2);
      }
    }
  }

  reset(): void { this.spare.push(...this.sparks.splice(0)); }

  dispose(): void {
    this.sparks.length = this.spare.length = 0;
  }
}
