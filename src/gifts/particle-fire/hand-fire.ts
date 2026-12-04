import type { Point } from '../../shared/stage.ts';
import { DUST_COLORS, HAND_FIRE } from './config.ts';
import type { FireGlyphs } from './glyphs.ts';
import type { PlumeAtlas } from './plume.ts';
import { handVisibility, type HandFlame, type TrackedHand } from './hand-interaction.ts';

interface Spark {
  x: number; y: number; vx: number; vy: number;
  age: number; life: number; size: number; color: number; glyph: number;
}

interface Emitter {
  point: Point;
  carry: number;
  lean: number;
}

export class HandFire {
  private readonly glow = document.createElement('canvas');
  private readonly paths = new WeakMap<HandFlame, Emitter>();
  private readonly sparks: Spark[] = [];
  private readonly spare: Spark[] = Array.from({ length: HAND_FIRE.dustLimit }, () =>
    ({ x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 0, size: 0, color: 0, glyph: -1 }));

  constructor(private readonly glyphs: FireGlyphs, private readonly plume: PlumeAtlas) {
    this.glow.width = this.glow.height = 64;
    const ctx = this.glow.getContext('2d');
    if (!ctx) throw new Error('Particle Fire could not create its hand glow.');
    const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    gradient.addColorStop(0, 'rgba(231, 249, 233, .91)');
    gradient.addColorStop(0.21, 'rgba(244, 119, 87, .75)');
    gradient.addColorStop(0.49, 'rgba(62, 169, 251, .39)');
    gradient.addColorStop(1, 'rgba(40, 91, 205, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 64, 64);
  }

  draw(ctx: CanvasRenderingContext2D, hands: readonly TrackedHand[], now: number, dt: number, alpha: number, emitting: boolean): number {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (const hand of hands) {
      const visible = handVisibility(hand, now);
      const { palm, tips, span, closed } = hand.sample;
      if (visible <= 0) continue;
      const size = Math.min(46, Math.max(10, span * 0.47));
      if (hand.palmFire) this.source(ctx, hand.palmFire, palm, size * (closed ? 0.84 : 2.55), now, dt, alpha, visible, emitting, closed ? 'closed' : 'palm');
      for (const [index, digit] of hand.digits.entries()) {
        if (digit.flame) this.source(ctx, digit.flame, tips[index]!, size * 1.22, now, dt, alpha, visible, emitting, 'tip');
      }
    }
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

  private source(ctx: CanvasRenderingContext2D, flame: HandFlame, point: Point, size: number, now: number,
    dt: number, alpha: number, visibility: number, emitting: boolean, kind: 'tip' | 'palm' | 'closed'): void {
    const progress = Math.min(1, (now - flame.litAt) / HAND_FIRE.transferMs);
    if (progress < 1) this.transfer(ctx, flame.origin, point, size, progress, alpha * visibility);
    let emitter = this.paths.get(flame);
    if (!emitter) {
      emitter = { point, carry: 0, lean: 0 };
      this.paths.set(flame, emitter);
    }
    const dx = point.x - emitter.point.x, dy = point.y - emitter.point.y;
    emitter.point = point;
    const sway = dt > 0 ? Math.max(-0.52, Math.min(0.52, -dx / dt * 0.003)) : 0;
    emitter.lean += (sway - emitter.lean) * (1 - Math.exp(-dt * 12));
    const phase = Math.max(0, now - flame.litAt) * 0.00127
      + Math.abs(flame.origin.x * 0.037 + flame.origin.y * 0.019) % 2 + 0.34;
    const gain = alpha * visibility;
    if (kind === 'closed') {
      this.core(ctx, point, size, gain);
    } else {
      const width = size * 1.44;
      const height = size * (kind === 'tip' ? 2.45 : 1.61);
      const angle = emitter.lean + Math.sin(phase * 5) * 0.12;
      this.plume.drawMiniature(ctx, phase + 0.57, point, width * 0.73, height * 1.05, angle - 0.20, gain * 0.56);
      this.plume.drawMiniature(ctx, phase, point, width, height, angle, gain);
      this.drawAccents(ctx, point, phase, size, height, angle, kind === 'tip' ? 5 : 7, gain);
    }
    if (!emitting || visibility < 1 || dt <= 0 || alpha <= 0.02) return;
    // Avoid streaks across the frame after a long gap or a sudden tracking jump.
    const path = Math.hypot(dx, dy) < size * 2.8 ? 1 : 0;
    emitter.carry += dt * (kind === 'palm' ? 72 : 31);
    while (emitter.carry >= 1) {
      emitter.carry--;
      const spark = this.spare.pop();
      if (!spark) break;
      const back = Math.random() * path;
      spark.x = point.x - dx * back + (Math.random() - 0.5) * size * 0.28;
      spark.y = point.y - dy * back + (Math.random() - 0.6) * size * 0.25;
      spark.vx = (Math.random() - 0.5) * 34 + Math.max(-40, Math.min(40, dx / dt * 0.15)) * path;
      spark.vy = -14 - Math.random() * 31;
      spark.age = 0;
      spark.life = 0.28 + Math.random() * 0.36;
      spark.size = Math.min(3.3, Math.max(1.6, size * 0.08));
      spark.color = Math.floor(Math.random() * DUST_COLORS.length);
      spark.glyph = Math.random() < 0.33 ? Math.floor(Math.random() * 8) : -1;
      this.sparks.push(spark);
    }
  }

  private drawAccents(ctx: CanvasRenderingContext2D, point: Point, phase: number,
    size: number, height: number, angle: number, accents: number, opacity: number): void {
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(angle);
    for (let i = 0; i < accents; i++) {
      const rise = (phase * (1 + i * 0.046) + i * 0.618) % 1;
      const lateral = Math.sin(i * 2.9 + rise * 4) * size * 0.21 * (1 + rise * 0.40);
      ctx.globalAlpha = opacity * Math.sin(rise * Math.PI) ** 1.35 * (0.93 - rise * 0.47);
      this.glyphs.draw(ctx, i, lateral, -height * (0.07 + rise * 0.78),
        Math.max(5, Math.min(12, size * 0.23)) * (1 - rise * 0.30));
    }
    ctx.restore();
  }

  private core(ctx: CanvasRenderingContext2D, point: Point, size: number, opacity: number): void {
    ctx.globalAlpha = opacity;
    ctx.drawImage(this.glow, point.x - size * 0.5, point.y - size * 0.67, size, size);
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
    this.glow.width = this.glow.height = 0;
  }
}
