import type { GiftFrame } from '../types.ts';
import { COLORS, FireAtlas } from './atlas.ts';
import { FIRE } from './config.ts';
import { PlumeAtlas } from './plume.ts';
import { HeadTracker, headOcclusion, headPoint, type HeadPose, type Vec3 } from './pose.ts';

interface GlyphAnchor extends Vec3 { readonly phase: number; readonly glyph: number }
interface Dust extends Vec3 {
  vx: number; vy: number; age: number; lifetime: number; size: number;
  color: number; phase: number;
}
const TAU = Math.PI * 2;
const clamp = (value: number, low = 0, high = 1): number => Math.min(high, Math.max(low, value));

function makeAnchors(): GlyphAnchor[] {
  const points: GlyphAnchor[] = [];
  // Rings keep the typographic rhythm while covering the entire ellipsoid.
  const rings = 12;
  for (let row = 0; row < rings; row++) {
    const y = -0.97 + row / (rings - 1) * 1.90;
    const r = Math.sqrt(1 - y * y);
    const count = Math.round(FIRE.glyphCount / rings * r * 1.22);
    for (let column = 0; column < count; column++) {
      const angle = TAU * (column + (row % 2) * 0.5) / count;
      const radius = 1.06 + 0.12 * Math.sin(row * 7 + column * 3);
      points.push({ x: Math.cos(angle) * r * radius, y: y * radius,
        z: Math.sin(angle) * r * radius, phase: column * 2.4 + row * 1.8, glyph: row * 13 + column });
    }
  }
  return points;
}

function colorAt(y: number, z: number, wave: number): number {
  const blend = z * 0.12 - y * 0.32 + wave * 0.40;
  if (blend > 0.48) return 4;
  if (blend > 0.22) return 3;
  if (blend > -0.12) return 2;
  return blend > -0.33 ? 0 : 1;
}

export class ParticleFire {
  private readonly tracker = new HeadTracker();
  private readonly atlas = new FireAtlas();
  private readonly plumes = new PlumeAtlas();
  private readonly anchors = makeAnchors();
  private readonly active: Dust[] = [];
  private readonly available: Dust[] = Array.from({ length: FIRE.dustLimit }, () =>
    ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, age: 0, lifetime: 0, size: 0, color: 0, phase: 0 }));
  private emission = 0;
  private previous: HeadPose | null = null;
  private viewportWidth = 0;
  private viewportHeight = 0;
  private intensity = 0;

  draw(frame: GiftFrame, density: number): { count: number; tracking: string } {
    const { context: ctx, stage } = frame;
    const time = frame.elapsedMs / 1000;
    const dt = Math.min(0.085, frame.deltaMs / 1000);
    const pose = this.tracker.update(frame.perception, stage, frame.elapsedMs);
    const responsive = clamp(frame.remainingMs / FIRE.fadeOutMs);
    const target = responsive * clamp(frame.elapsedMs / FIRE.rampInMs);
    this.intensity += (target - this.intensity) * (1 - Math.exp(-dt * 20));
    const alpha = Math.min(this.intensity, responsive);

    if (stage.width !== this.viewportWidth || stage.height !== this.viewportHeight) {
      // Existing plumes remain independent of the head; a viewport resize moves
      // them into the new coordinate space without injecting a head velocity.
      for (const dust of this.active) {
        dust.x *= stage.width / this.viewportWidth;
        dust.y *= stage.height / this.viewportHeight;
        dust.z *= stage.width / this.viewportWidth;
        dust.vx *= stage.width / this.viewportWidth;
        dust.vy *= stage.height / this.viewportHeight;
      }
      this.previous = null;
      this.viewportWidth = stage.width;
      this.viewportHeight = stage.height;
    }
    if (pose?.opacity === 1 && frame.remainingMs > FIRE.fadeOutMs) this.emit(pose, dt, time, density);
    this.previous = pose;
    this.advance(dt, time, stage.width, stage.height);

    if (alpha > 0.01) this.dimSurroundings(ctx, stage.width, stage.height, pose, alpha);
    const visibility = pose ? headOcclusion(pose) : () => 1;
    if (pose) this.drawHead(ctx, pose, time, alpha, density, visibility);
    ctx.globalCompositeOperation = 'screen';
    for (const dust of this.active) {
      const opacity = alpha * (1 - dust.age / dust.lifetime) ** 1.7 * visibility(dust);
      if (opacity < 0.012) continue;
      ctx.globalAlpha = opacity * 0.66;
      ctx.fillStyle = COLORS[dust.color]!;
      ctx.fillRect(dust.x, dust.y, dust.size, dust.size);
    }
    return { count: this.active.length, tracking: pose?.opacity === 1 ? 'Tracking' : pose ? 'Fading' : 'Waiting for face' };
  }

  private dimSurroundings(ctx: CanvasRenderingContext2D, width: number, height: number,
    pose: HeadPose | null, alpha: number): void {
    if (!pose) return;
    const { x, y } = pose.center;
    const shadow = ctx.createRadialGradient(x, y, pose.scale * 0.32,
      x, y, Math.max(pose.scale * 1.55, Math.min(width, height) * 0.58));
    shadow.addColorStop(0, 'rgba(6, 10, 28, 0.06)');
    shadow.addColorStop(0.51, 'rgba(6, 10, 28, 0.20)');
    shadow.addColorStop(1, 'rgba(6, 10, 28, 0.47)');
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha * pose.opacity;
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, width, height);
  }

  private drawHead(ctx: CanvasRenderingContext2D, pose: HeadPose, time: number, alpha: number,
    density: number, visibility: (point: Vec3) => number): void {
    const gain = alpha * pose.opacity;
    const size = pose.scale;
    const angle = Math.atan2(-pose.down.x, pose.down.y) * 0.42;
    const middle = headPoint(pose, 0, -0.30, 0.31);
    const yaw = Math.abs(pose.front.x) / Math.hypot(pose.front.x, pose.front.y, pose.front.z);
    ctx.globalCompositeOperation = 'source-over';
    this.plumes.draw(ctx, time, middle.x, middle.y, size * (2.28 - 0.13 * yaw),
      size * 2.85, angle, gain);
    ctx.globalCompositeOperation = 'screen';
    const glyphSize = clamp(size * 0.086, 6, 19);
    const patchA = headPoint(pose, 0.02 + Math.sin(time * 1.45) * 0.22, 0.40, 0.91);
    const patchB = headPoint(pose, -0.40 + Math.sin(time * 1.25) * 0.10, -0.21, 0.79);
    for (let i = 0; i < this.anchors.length; i++) {
      const anchor = this.anchors[i]!;
      if ((i * 73 % 101) / 101 > density) continue;
      const wave = Math.sin(time * 4.3 + anchor.phase);
      const curl = Math.sin(time * 2.4 + anchor.y * 4 + anchor.z);
      const point = headPoint(pose, anchor.x + curl * 0.07, anchor.y - 0.045 * wave, anchor.z + curl * 0.08);
      const center = Math.hypot((point.x - patchA.x) / (size * 0.43), (point.y - patchA.y) / (size * 0.54));
      const upper = Math.hypot((point.x - patchB.x) / (size * 0.27), (point.y - patchB.y) / (size * 0.31));
      const lit = clamp(1 - Math.min(center, upper * 1.15));
      const opacity = visibility(point) * lit ** 0.68 * (0.70 + wave * 0.19);
      if (opacity < 0.02) continue;
      ctx.globalAlpha = gain * opacity;
      this.atlas.drawGlyph(ctx, anchor.glyph, colorAt(anchor.y, anchor.z, curl),
        point.x, point.y, glyphSize * (1 + (point.z - pose.center.z) / size * 0.18));
    }
  }

  private emit(pose: HeadPose, dt: number, time: number, density: number): void {
    const previous = this.previous;
    const inheritedX = previous && dt > 0 ? clamp((pose.center.x - previous.center.x) / dt, -420, 420) * 0.19 : 0;
    const inheritedY = previous && dt > 0 ? clamp((pose.center.y - previous.center.y) / dt, -420, 420) * 0.13 : 0;
    this.emission += FIRE.dustPerSecond * density * dt;
    while (this.emission >= 1) {
      this.emission--;
      const dust = this.available.pop();
      if (!dust) { this.emission = 0; return; }
      const angle = Math.random() * TAU;
      const y = Math.random() < 0.76 ? -Math.random() : Math.random() * 1.65 - 0.88;
      const radius = Math.sqrt(1 - y * y) * (1.03 + Math.random() * 0.36);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const point = headPoint(pose, x, y, z);
      dust.x = point.x; dust.y = point.y; dust.z = point.z;
      dust.vx = inheritedX + (x * 0.18 + (Math.random() - 0.5) * 0.36) * pose.scale;
      dust.vy = inheritedY - pose.scale * (0.19 + Math.random() * 0.78);
      dust.age = 0; dust.lifetime = 0.38 + Math.random() * 1.03; dust.phase = angle;
      dust.color = colorAt(y, z, Math.sin(time + angle));
      dust.size = clamp(pose.scale * (0.003 + Math.random() * 0.006), 0.55, 1.65);
      this.active.push(dust);
    }
  }

  private advance(dt: number, time: number, width: number, height: number): void {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const dust = this.active[i]!;
      dust.age += dt;
      if (dust.age >= dust.lifetime || dust.y < -48 || dust.y > height + 48 || dust.x < -48 || dust.x > width + 48) {
        this.active[i] = this.active[this.active.length - 1]!;
        this.active.pop();
        this.available.push(dust);
        continue;
      }
      dust.vx += (Math.sin(time * 4 + dust.phase + dust.y * 0.025) * 92 - dust.vx * 1.8) * dt;
      dust.vy += (-42 - dust.vy * 0.30) * dt;
      dust.x += dust.vx * dt;
      dust.y += dust.vy * dt;
    }
  }

  dispose(): void {
    this.active.length = this.available.length = 0;
    this.atlas.dispose();
    this.plumes.dispose();
  }
}
