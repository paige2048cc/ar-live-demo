import type { Point } from '../../shared/stage.ts';
import { HEIGHT_FIELD } from './config.ts';

export interface WaveParameters {
  readonly waveSpeed: number;
  readonly waveDamping: number;
  readonly waveRestoring: number;
}

export class MirrorHeightField {
  readonly resolution: number;
  private readonly height: Float32Array<ArrayBuffer>;
  private readonly velocity: Float32Array<ArrayBuffer>;
  private readonly interior: number[];
  private accumulatedMs = 0;
  private moving = false;
  private dirty = false;

  constructor(resolution: number = HEIGHT_FIELD.resolution) {
    this.resolution = resolution;
    this.height = new Float32Array(resolution * resolution);
    this.velocity = new Float32Array(this.height.length);
    this.interior = [];
    for (let y = 1; y < resolution - 1; y++) {
      for (let x = 1; x < resolution - 1; x++) {
        const px = this.coordinate(x), py = this.coordinate(y);
        if (px * px + py * py < 1) this.interior.push(y * resolution + x);
      }
    }
  }

  get active(): boolean { return this.moving; }

  private coordinate(index: number): number {
    return index * 2 / (this.resolution - 1) - 1;
  }

  /** Original-direction glass coordinates. Origin is the mirror center, +X is
   * right, +Y is down. Radius is relative to the glass radius; positive depth
   * pushes the glass inward. The rim is fixed at zero. */
  press(position: Point, radius: number, depth: number): void {
    if (!Number.isFinite(position.x) || !Number.isFinite(position.y) ||
        !Number.isFinite(radius) || radius <= 0 || !Number.isFinite(depth) || depth <= 0) return;
    const radiusSquared = radius * radius;
    for (const index of this.interior) {
      const dx = this.coordinate(index % this.resolution) - position.x;
      const dy = this.coordinate(Math.floor(index / this.resolution)) - position.y;
      const falloff = 1 - (dx * dx + dy * dy) / radiusSquared;
      if (falloff <= 0) continue;
      this.height[index] = this.height[index]! - depth * falloff * falloff;
      this.moving = this.dirty = true;
    }
  }

  /** Returns texture data only when a press or a fixed step changed the surface. */
  advance(deltaMs: number, options: WaveParameters): Float32Array<ArrayBuffer> | null {
    if (this.moving) {
      const { stepMs, maxStepsPerFrame } = HEIGHT_FIELD;
      this.accumulatedMs = Math.min(this.accumulatedMs + deltaMs, stepMs * maxStepsPerFrame);
      while (this.accumulatedMs >= stepMs && this.moving) {
        this.accumulatedMs -= stepMs;
        this.step(options);
        this.dirty = true;
      }
    }
    if (!this.dirty) return null;
    this.dirty = false;
    return this.height;
  }

  private step({ waveSpeed, waveDamping, waveRestoring }: WaveParameters): void {
    const { height, velocity, resolution } = this;
    const coupling = waveSpeed * waveSpeed;
    // Compute acceleration from the same height snapshot for every cell.
    for (const i of this.interior) {
      const h = height[i]!;
      const laplacian = height[i - 1]! + height[i + 1]! +
        height[i - resolution]! + height[i + resolution]! - 4 * h;
      velocity[i] = (velocity[i]! + coupling * laplacian - waveRestoring * h) * (1 - waveDamping);
    }
    let peak = 0;
    for (const i of this.interior) {
      const next = height[i]! + velocity[i]!;
      height[i] = next;
      peak = Math.max(peak, Math.abs(next), Math.abs(velocity[i]!));
    }
    if (peak < HEIGHT_FIELD.restThreshold) {
      height.fill(0);
      velocity.fill(0);
      this.moving = false;
      this.accumulatedMs = 0;
    }
  }
}
