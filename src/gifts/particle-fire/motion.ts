import type { Point } from '../../shared/stage.ts';

interface Anchor extends Point { readonly time: number }

const HISTORY_MS = 250;

/** Each height band samples where its root was when that part of the flame rose. */
export class PlumeMotion {
  private readonly history: Anchor[] = [];
  private scale = 1;
  private wind: Point = { x: 0, y: 0 };

  private readonly lagMs: number;

  constructor(lagMs = 220) { this.lagMs = lagMs; }

  update(point: Point, time: number, scale: number): void {
    const last = this.history.at(-1);
    if (last && (time - last.time > 200 || Math.hypot(point.x - last.x, point.y - last.y) > scale * 0.82)) {
      this.reset();
    }
    if (last?.time === time) return;
    this.history.push({ x: point.x, y: point.y, time });
    this.scale = scale;
    while (this.history.length > 2 && time - this.history[1]!.time > HISTORY_MS) this.history.shift();
  }

  setWind(wind: Point): void { this.wind = wind; }

  offset(lift: number): Point {
    const latest = this.history.at(-1);
    const oldest = this.history[0];
    if (!latest || !oldest || lift <= 0) return { x: 0, y: 0 };
    // The attached root is current. Higher bands sample farther back.
    const earlier = latest.time - this.lagMs * lift ** 1.52;
    let before = oldest;
    let after = oldest;
    for (const point of this.history) {
      after = point;
      if (after.time >= earlier) break;
      before = point;
    }
    const progress = after.time > before.time
      ? Math.max(0, Math.min(1, (earlier - before.time) / (after.time - before.time))) : 0;
    const dx = before.x + (after.x - before.x) * progress - latest.x;
    const dy = before.y + (after.y - before.y) * progress - latest.y;
    const limit = this.scale * 0.43 * lift;
    const exposure = lift ** 1.34;
    return {
      x: Math.max(-limit, Math.min(limit, dx)) + this.wind.x * exposure,
      y: Math.max(-limit * 0.52, Math.min(limit * 0.52, dy * 0.65)) + this.wind.y * exposure,
    };
  }

  reset(): void { this.history.length = 0; this.wind = { x: 0, y: 0 }; }
}
