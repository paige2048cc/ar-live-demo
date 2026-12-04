import type { GiftFrame } from '../types.ts';
import { DUST_COLORS, FIRE } from './config.ts';
import { PlumeAtlas } from './plume.ts';
import { HeadTracker, headFireEnvelope, headOcclusion, headPoint, type HeadPose, type Vec3 } from './pose.ts';

interface Dust extends Vec3 {
  vx: number; vy: number; age: number; lifetime: number; size: number;
  color: number; phase: number;
}
const TAU = Math.PI * 2;
const clamp = (value: number, low = 0, high = 1): number => Math.min(high, Math.max(low, value));

function colorAt(y: number, z: number, wave: number): number {
  const blend = z * 0.12 - y * 0.32 + wave * 0.40;
  if (blend > 0.48) return 4;
  if (blend > 0.22) return 3;
  if (blend > -0.12) return 2;
  return blend > -0.33 ? 0 : 1;
}

export class ParticleFire {
  private readonly tracker = new HeadTracker();
  private readonly plume = new PlumeAtlas();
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

    if (alpha > 0.01) this.tintCamera(ctx, stage.width, stage.height, alpha);
    const visibility = pose ? headOcclusion(pose) : () => 1;
    if (pose) {
      const { center, width, height, angle } = headFireEnvelope(pose);
      this.plume.draw(ctx, time, center.x, center.y, width, height, angle, alpha * pose.opacity);
    }
    ctx.globalCompositeOperation = 'screen';
    for (const dust of this.active) {
      const opacity = alpha * (1 - dust.age / dust.lifetime) ** 1.25 * visibility(dust);
      if (opacity < 0.012) continue;
      ctx.globalAlpha = opacity * 0.91;
      ctx.fillStyle = DUST_COLORS[dust.color]!;
      ctx.fillRect(dust.x, dust.y, dust.size, dust.size);
    }
    return { count: this.active.length, tracking: pose?.opacity === 1 ? 'Tracking' : pose ? 'Fading' : 'Waiting for face' };
  }

  private tintCamera(ctx: CanvasRenderingContext2D, width: number, height: number, alpha: number): void {
    const x = width * 0.5, y = height * 0.41;
    const shade = ctx.createRadialGradient(x, y, Math.min(width, height) * 0.12,
      x, y, Math.hypot(width, height) * 0.46);
    shade.addColorStop(0, 'rgba(7, 13, 32, 0.51)');
    shade.addColorStop(0.56, 'rgba(7, 13, 32, 0.60)');
    shade.addColorStop(1, 'rgba(7, 13, 32, 0.72)');
    // The camera gets the tint before the fire is drawn. DOM overlays stay readable.
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = alpha;
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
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
      dust.size = clamp(pose.scale * (0.0028 + Math.random() * 0.006), 0.45, 1.45);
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
    this.plume.dispose();
  }
}
