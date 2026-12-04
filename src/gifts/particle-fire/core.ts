import { COLORS, type FireAtlas } from './atlas.ts';
import { projectHeadParticle, type HeadPose, type Vec3 } from './pose.ts';

const RASTER = 200;
const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

interface Region {
  readonly x: number; readonly y: number; readonly z: number;
  readonly width: number; readonly height: number; readonly thickness: number;
  readonly color: number; readonly count: number; readonly weight: number;
}

// Overlapping regions keep a connected body. Every sample has its own depth,
// so a profile still shows a bright body when a front region turns away.
const REGIONS: readonly Region[] = [
  { x: -0.19, y: 0.14, z: 1.09, width: 0.57, height: 0.47, thickness: 0.30, color: 2, count: 40, weight: 0.79 },
  { x: 0.31, y: -0.13, z: 1.04, width: 0.52, height: 0.52, thickness: 0.28, color: 1, count: 40, weight: 0.65 },
  { x: 0.03, y: 0.16, z: 1.23, width: 0.36, height: 0.33, thickness: 0.24, color: 3, count: 26, weight: 0.73 },
  { x: -0.83, y: -0.20, z: 0.57, width: 0.40, height: 0.49, thickness: 0.42, color: 2, count: 28, weight: 0.62 },
  { x: 0.79, y: -0.27, z: 0.55, width: 0.43, height: 0.46, thickness: 0.43, color: 0, count: 30, weight: 0.68 },
  { x: -0.55, y: -0.42, z: -0.95, width: 0.51, height: 0.44, thickness: 0.30, color: 2, count: 24, weight: 0.49 },
  { x: 0.55, y: -0.35, z: -1.01, width: 0.51, height: 0.48, thickness: 0.29, color: 0, count: 25, weight: 0.50 },
];

interface Sample extends Vec3 {
  readonly phase: number; readonly color: number; readonly weight: number; readonly radius: number;
  readonly point: Vec3;
  opacity: number; scale: number;
}

function buildSamples(): Sample[] {
  return REGIONS.flatMap((region, regionIndex) => Array.from({ length: region.count }, (_, i) => {
    const unitY = 2 * (i + 0.5) / region.count - 1;
    const ring = Math.sqrt(1 - unitY * unitY);
    const angle = (i + regionIndex * 0.43) * GOLDEN_ANGLE;
    const spread = Math.cbrt((((i + 1) * 37) % 101 + 1) / 102);
    return {
      x: region.x + Math.cos(angle) * ring * spread * region.width,
      y: region.y + unitY * spread * region.height,
      z: region.z + Math.sin(angle) * ring * spread * region.thickness,
      phase: angle % TAU, color: region.color,
      radius: 0.23 + (1 - spread) * 0.24, weight: region.weight * (1 - spread * 0.28),
      point: { x: 0, y: 0, z: 0 }, opacity: 0, scale: 1,
    };
  }));
}

/** Rasterize the light contributed by depth-sorted particles on a small local buffer. */
export class FireCore {
  private readonly canvas = document.createElement('canvas');
  private readonly context: CanvasRenderingContext2D;
  private readonly samples = buildSamples();
  private readonly visible: Sample[] = [];

  constructor() {
    this.canvas.width = this.canvas.height = RASTER;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Particle Fire could not create its core buffer.');
    this.context = context;
  }

  draw(ctx: CanvasRenderingContext2D, atlas: FireAtlas, pose: HeadPose, time: number,
    gain: number, coverage: (point: Vec3) => number): void {
    if (gain <= 0.01) return;
    const visible = this.visible;
    visible.length = 0;
    for (const sample of this.samples) {
      const curl = Math.sin(time * 2.2 + sample.y * 3.9);
      const flutter = Math.sin(time * 3.5 + sample.phase);
      sample.scale = projectHeadParticle(pose, sample.x + curl * 0.09, sample.y + 0.045 * flutter,
        sample.z + 0.055 * curl, sample.point);
      // Glow on the rear should not light the entire front surface through the skull.
      const opacity = coverage(sample.point);
      if (opacity < 0.015) continue;
      sample.opacity = opacity * sample.weight * (0.74 + flutter * 0.11 + curl * 0.12);
      visible.push(sample);
    }
    visible.sort((a, b) => a.point.z - b.point.z);

    const context = this.context;
    const extent = pose.scale * 2.44;
    const left = pose.center.x - extent * 0.5, top = pose.center.y - extent * 0.5;
    const scale = RASTER / extent;
    context.clearRect(0, 0, RASTER, RASTER);
    for (const sample of visible) {
      context.globalAlpha = sample.opacity;
      atlas.drawGlow(context, sample.color,
        (sample.point.x - left) * scale, (sample.point.y - top) * scale,
        sample.radius * pose.scale * scale * sample.scale);
    }
    // Source-over protects the colored body on bright skin. The sharper grain
    // pass is drawn over it separately in camera depth order.
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = gain * 0.88;
    ctx.drawImage(this.canvas, left, top, extent, extent);
    // Small bright grains travel with the same volume as the colored core.
    ctx.globalCompositeOperation = 'screen';
    for (const sample of visible) {
      if (sample.weight < 0.43) continue;
      const grain = Math.max(0.7, Math.min(2, pose.scale * 0.008 * sample.scale));
      ctx.globalAlpha = gain * sample.opacity * 0.67;
      ctx.fillStyle = COLORS[sample.color]!;
      ctx.fillRect(sample.point.x - grain / 2, sample.point.y - grain / 2, grain, grain);
    }
  }

  dispose(): void { this.canvas.width = this.canvas.height = 0; }
}
