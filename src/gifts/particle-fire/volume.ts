import { COLORS, type FireAtlas } from './atlas.ts';
import { projectHeadParticle, type HeadPose, type Vec3 } from './pose.ts';

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const BODY_PARTICLES = 1520;
const GLOW_PARTICLES = 88;
const LAYERS = 7;
const TAU = Math.PI * 2;

interface Grain {
  readonly height: number;
  readonly angle: number;
  readonly radius: number;
  readonly phase: number;
  readonly size: number;
  readonly threshold: number;
  readonly glow: boolean;
  readonly point: Vec3;
  depthScale: number;
  opacity: number;
  color: number;
}

const clamp = (value: number): number => Math.max(0, Math.min(1, value));

function buildCloud(): Grain[] {
  let state = 0x7ab19de1;
  const random = (): number => {
    state = Math.imul(1664525, state) + 1013904223 | 0;
    return (state >>> 0) / 0x100000000;
  };
  return Array.from({ length: BODY_PARTICLES + GLOW_PARTICLES }, (_, index) => {
    const glow = index < GLOW_PARTICLES;
    const fraction = glow ? (index + random()) / GLOW_PARTICLES
      : (index - GLOW_PARTICLES + random()) / BODY_PARTICLES;
    return {
      height: 1 - 2 * fraction, angle: index * GOLDEN_ANGLE % TAU,
      radius: 0.93 + random() * 0.35, phase: random() * TAU, size: random(),
      threshold: random(), glow, point: { x: 0, y: 0, z: 0 }, depthScale: 1, opacity: 0, color: 0,
    };
  });
}

function colorFor(x: number, y: number, z: number, phase: number): number {
  const streak = x + 0.26 * Math.sin(phase + y * 4.2) + y * 0.16;
  if (z > 0.80 && Math.abs(streak) < 0.28 && y > -0.43) return 3;
  if (streak < -0.16) return 2;
  if (streak > 0.66 || z < -0.12) return 0;
  return streak > 0.27 ? 1 : 4;
}

/** Grain and glow centers occupy the same rotating three-dimensional shell. */
export class HeadVolume {
  private readonly grains = buildCloud();
  private readonly layers: Grain[][] = Array.from({ length: LAYERS }, () => []);
  private readonly glyphPoint: Vec3 = { x: 0, y: 0, z: 0 };

  draw(ctx: CanvasRenderingContext2D, atlas: FireAtlas, pose: HeadPose, time: number,
    gain: number, density: number, visible: (point: Vec3) => number): void {
    for (const layer of this.layers) layer.length = 0;
    const phase = time * 2.0;
    for (const grain of this.grains) {
      if (grain.threshold > density && !grain.glow) continue;
      const roll = Math.sin(phase + grain.height * 3.8);
      const ripple = Math.sin(phase * 1.7 + grain.phase);
      const angle = grain.angle + 0.19 * roll + 0.052 * ripple;
      const radial = Math.sqrt(1 - grain.height ** 2) * grain.radius * (1 + 0.044 * ripple);
      const x = Math.cos(angle) * radial;
      const z = Math.sin(angle) * radial;
      // Pull the crown backward along the skull and keep the dense cap close to it.
      const y = grain.height * 0.94 - 0.08 + 0.029 * ripple;
      grain.depthScale = projectHeadParticle(pose, x * 1.11, y,
        z < 0 ? z * 1.24 - 0.11 : z * 1.03, grain.point);
      const coverage = visible(grain.point);
      if (coverage < 0.012) continue;
      const depth = (grain.point.z - pose.center.z) / pose.scale;
      const near = clamp(0.49 + depth * 1.08);
      const cap = 1 - clamp((-y - 0.63) / 0.62) * 0.40;
      const hotspot = clamp((z - 0.28) * 1.5) * clamp(1 - Math.abs(x + 0.12 + 0.15 * roll))
        * clamp(1 - Math.abs(y - 0.10) * 1.35);
      grain.opacity = gain * coverage * cap * (0.26 + 0.66 * near)
        * (0.81 + ripple * 0.17 + hotspot * 0.20);
      grain.color = colorFor(x, y, z, phase);
      const layer = Math.min(LAYERS - 1, Math.floor(near * LAYERS));
      this.layers[layer]!.push(grain);
    }
    ctx.globalCompositeOperation = 'screen';
    for (const layer of this.layers) {
      for (const grain of layer) {
        const { x, y } = grain.point;
        if (grain.glow) {
          ctx.globalAlpha = grain.opacity * 0.64;
          atlas.drawGlow(ctx, grain.color, x, y, pose.scale * (0.22 + grain.size * 0.39) * grain.depthScale);
        } else {
          const size = Math.min(2.4, Math.max(0.65, pose.scale * (0.0045 + grain.size * 0.0095) * grain.depthScale));
          ctx.globalAlpha = grain.opacity * 0.90;
          ctx.fillStyle = COLORS[grain.color]!;
          ctx.fillRect(x - size * 0.5, y - size * 0.5, size, size);
        }
      }
    }
    this.drawGlyphs(ctx, atlas, pose, phase, gain, visible);
  }

  private drawGlyphs(ctx: CanvasRenderingContext2D, atlas: FireAtlas, pose: HeadPose,
    phase: number, gain: number, visible: (point: Vec3) => number): void {
    ctx.globalCompositeOperation = 'source-over';
    const size = Math.max(5, Math.min(17, pose.scale * 0.085));
    for (let row = -5; row <= 5; row++) {
      const bend = Math.sin(phase + row * 0.45) * 0.075;
      for (let column = -5; column <= 5; column++) {
        const edge = Math.hypot(column / 5.5, row / 6.0);
        if (edge >= 1) continue;
        const x = column * 0.132 + bend;
        const y = row * 0.122 + 0.095;
        const z = 0.12 + Math.sqrt(Math.max(0, 1 - x * x - y * y)) * 1.01;
        const scale = projectHeadParticle(pose, x, y, z, this.glyphPoint);
        const seed = (row + 5) * 13 + (column + 5) * 3;
        const brightness = gain * visible(this.glyphPoint) * (1 - edge ** 2) ** 1.6
          * (0.82 + Math.sin(phase + seed) * 0.14);
        if (brightness < 0.04) continue;
        ctx.globalAlpha = brightness;
        atlas.drawGlyph(ctx, seed, this.glyphPoint.x, this.glyphPoint.y, size * scale);
      }
    }
  }
}
