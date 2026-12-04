import type { PerceptionResult } from '../../vision.ts';
import { normalizedToStagePixel, type Stage } from '../../shared/stage.ts';
import { FIRE } from './config.ts';

export interface Vec3 { x: number; y: number; z: number }
interface HeadSample {
  readonly top: Vec3;
  readonly chin: Vec3;
  readonly across: Vec3;
}
export interface HeadPose {
  readonly center: Vec3;
  /** Scaled, orthogonal local axes in stage coordinates, positive Z toward the viewer. */
  readonly right: Vec3;
  readonly down: Vec3;
  readonly front: Vec3;
  readonly scale: number;
  readonly opacity: number;
}

function unit(v: Vec3): Vec3 {
  const n = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / n, y: v.y / n, z: v.z / n };
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return { x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x };
}

function scale(v: Vec3, amount: number): Vec3 {
  return { x: v.x * amount, y: v.y * amount, z: v.z * amount };
}

function delta(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function mix(a: Vec3, b: Vec3, alpha: number): Vec3 {
  return { x: a.x + (b.x - a.x) * alpha, y: a.y + (b.y - a.y) * alpha, z: a.z + (b.z - a.z) * alpha };
}

function project(point: Vec3, stage: Stage): Vec3 {
  // The head can extend beyond the crop. Preserve coordinates even there.
  const xy = normalizedToStagePixel(point, stage, { clip: false })!;
  return { ...xy, z: -point.z * stage.crop.sourceWidth / stage.crop.width * stage.width };
}

export function headPoint(pose: HeadPose, x: number, y: number, z: number): Vec3 {
  return {
    x: pose.center.x + pose.right.x * x + pose.down.x * y + pose.front.x * z,
    y: pose.center.y + pose.right.y * x + pose.down.y * y + pose.front.y * z,
    z: pose.center.z + pose.right.z * x + pose.down.z * y + pose.front.z * z,
  };
}

/** Estimate skull volume from the face mesh, including relative depth at the outer eyes. */
export function fitHead(sample: HeadSample, stage: Stage, opacity: number): HeadPose | null {
  const top = project(sample.top, stage);
  const vertical = delta(project(sample.chin, stage), top);
  const across = delta(project(sample.across, stage), project({ x: 0, y: 0, z: 0 }, stage));
  const height = Math.hypot(vertical.x, vertical.y, vertical.z);
  if (height < 6 || Math.hypot(across.x, across.y, across.z) < 2) return null;
  const right = unit(across);
  const front = unit(cross(right, unit(vertical)));
  if (Math.hypot(front.x, front.y, front.z) < 0.5) return null;
  const down = cross(front, right);
  // The upper face lies in front of the skull center. Recessing the volume lets the
  // crown, ears and back sweep around the face as yaw changes.
  return {
    center: {
      x: top.x + down.x * height * 0.31 - front.x * height * 0.32,
      y: top.y + down.y * height * 0.31 - front.y * height * 0.32,
      z: top.z + down.z * height * 0.31 - front.z * height * 0.32,
    },
    right: scale(right, height * 0.50),
    down: scale(down, height * 0.68),
    front: scale(front, height * 0.47),
    scale: height,
    opacity,
  };
}

export class HeadTracker {
  private previous: HeadSample | null = null;
  private stamp = -Infinity;
  private lastSeen = -Infinity;

  update(perception: PerceptionResult, stage: Stage, timeMs: number): HeadPose | null {
    if (perception.timestampMs !== this.stamp) {
      this.stamp = perception.timestampMs;
      const face = perception.faceLandmarks[0];
      const top = face?.[10], chin = face?.[152], left = face?.[33], right = face?.[263];
      if (top && chin && left && right &&
          [top, chin, left, right].every(p => Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z))) {
        // The outer-eye axis supplies roll and yaw in the original video space.
        const across = delta(right, left);
        const sample = { top, chin, across };
        const elapsed = timeMs - this.lastSeen;
        const previous = this.previous;
        if (previous && elapsed <= FIRE.lookHoldMs) {
          const alpha = 1 - Math.exp(-elapsed / FIRE.poseSmoothingMs);
          this.previous = {
            top: mix(previous.top, top, alpha),
            chin: mix(previous.chin, chin, alpha),
            across: mix(previous.across, across, alpha),
          };
        } else this.previous = sample;
        this.lastSeen = timeMs;
      }
    }
    const lostFor = timeMs - this.lastSeen;
    const opacity = Math.max(0, Math.min(1, 1 - (lostFor - FIRE.lookHoldMs) / FIRE.lookFadeMs));
    return this.previous && opacity > 0 ? fitHead(this.previous, stage, opacity) : null;
  }
}

/** Keep the plume anchored lower than the crown while covering the side and back. */
export function headFireEnvelope(pose: HeadPose) {
  const yaw = Math.abs(pose.front.x) / Math.hypot(pose.front.x, pose.front.y, pose.front.z);
  return {
    center: headPoint(pose, 0, -0.015, -0.065),
    width: pose.scale * (2.22 + 0.21 * yaw),
    height: pose.scale * 1.96,
    angle: Math.atan2(-pose.down.x, pose.down.y) * 0.42,
  };
}

/** Project the skull's three axes to an ellipse for the far flame mask. */
export function headSilhouette(pose: HeadPose) {
  const axes = [pose.right, pose.down, pose.front];
  let xx = 0, xy = 0, yy = 0;
  for (const axis of axes) {
    xx += axis.x * axis.x;
    xy += axis.x * axis.y;
    yy += axis.y * axis.y;
  }
  const span = Math.hypot(xx - yy, 2 * xy);
  return {
    width: Math.sqrt((xx + yy + span) * 0.5) * 1.05,
    height: Math.sqrt(Math.max(0, (xx + yy - span) * 0.5)) * 1.04,
    angle: Math.atan2(2 * xy, xx - yy) * 0.5,
  };
}

/** Orthographic ellipsoid silhouette and conditional mid-depth at a screen point. */
export function headOcclusion(pose: HeadPose): (point: Vec3) => number {
  const axes = [pose.right, pose.down, pose.front];
  const xx = axes.reduce((sum, axis) => sum + axis.x * axis.x, 0);
  const xy = axes.reduce((sum, axis) => sum + axis.x * axis.y, 0);
  const yy = axes.reduce((sum, axis) => sum + axis.y * axis.y, 0);
  const zx = axes.reduce((sum, axis) => sum + axis.z * axis.x, 0);
  const zy = axes.reduce((sum, axis) => sum + axis.z * axis.y, 0);
  const determinant = xx * yy - xy * xy;
  if (determinant < 1) return () => 1;
  return point => {
    const x = point.x - pose.center.x, y = point.y - pose.center.y;
    const u = (yy * x - xy * y) / determinant, v = (xx * y - xy * x) / determinant;
    const r2 = x * u + y * v;
    if (r2 >= 1.06 || point.z >= pose.center.z + zx * u + zy * v) return 1;
    // Slowly reveal the rear shell around the edge rather than letting rows pop.
    return Math.max(0, (r2 - 0.76) / 0.30);
  };
}
