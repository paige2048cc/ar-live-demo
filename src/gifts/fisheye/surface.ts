import type { Point } from '../../shared/stage.ts';
import { SURFACE } from './config.ts';

export type SurfaceLobe = readonly [x: number, y: number, radius: number, strength: number];
export const EMPTY_LOBE: SurfaceLobe = [0, 0, 1, 0];
export type SurfaceMap = (point: Point) => Point;

// Each term is the analytic derivative of a scalar height. The renderer and
// debug measurement evaluate the same surface in original-direction glass space.
export const surfaceShader = `
vec2 baseGradient(vec2 point, vec2 focus, float strength) {
  float edge = 1.0 - dot(point, point);
  vec2 tilt = focus * ${SURFACE.baseTilt};
  return strength * (tilt * edge * edge - 4.0 * point * edge * (0.25 + dot(tilt, point)));
}

vec2 gaussianGradient(vec2 delta, float sigma, float gain, float shear) {
  vec2 oriented = delta + shear * delta.yx;
  return -gain * exp(-0.5 * dot(delta, oriented) / (sigma * sigma)) * oriented;
}

vec2 expressionGradient(vec2 point, vec4 bulge) {
  return gaussianGradient(point - bulge.xy, bulge.z, bulge.w, 0.0);
}

vec2 pressGradient(vec2 point, vec4 press) {
  vec2 delta = point - press.xy;
  vec2 oriented = delta + ${SURFACE.pressShear} * delta.yx;
  float t = dot(delta, oriented) / (press.z * press.z);
  float coreSquared = ${SURFACE.dentCoreRatio} * ${SURFACE.dentCoreRatio};
  float core = max(0.0, 1.0 - t / coreSquared);
  float radialSlope = exp(-t) * (1.0 - t) + 3.0 * ${SURFACE.dentDepth} * core * core / coreSquared;
  return -2.0 * press.w * ${SURFACE.pressGain} * oriented * radialSlope;
}
`;

export function baseGradient(point: Point, focus: Point, strength: number): Point {
  const edge = 1 - point.x ** 2 - point.y ** 2;
  const x = focus.x * SURFACE.baseTilt, y = focus.y * SURFACE.baseTilt;
  const slope = 4 * edge * (.25 + x * point.x + y * point.y);
  return { x: strength * (x * edge ** 2 - point.x * slope), y: strength * (y * edge ** 2 - point.y * slope) };
}

function gaussianGradient(point: Point, lobe: SurfaceLobe, shear = 0): Point {
  const [x, y, sigma, strength] = lobe;
  const dx = point.x - x, dy = point.y - y;
  const ux = dx + shear * dy, uy = dy + shear * dx;
  const weight = -strength * Math.exp(-.5 * (dx * ux + dy * uy) / (sigma * sigma));
  return { x: ux * weight, y: uy * weight };
}

export function pressRidgeRadius(radius: number): number {
  return radius * SURFACE.defaultRidgeRadius;
}

export function pressGradient(point: Point, press: SurfaceLobe): Point {
  const [x, y, radius, strength] = press;
  const dx = point.x - x, dy = point.y - y;
  const ux = dx + SURFACE.pressShear * dy, uy = dy + SURFACE.pressShear * dx;
  const t = (dx * ux + dy * uy) / (radius * radius);
  const coreSquared = SURFACE.dentCoreRatio ** 2;
  const core = Math.max(0, 1 - t / coreSquared);
  const slope = -2 * strength * SURFACE.pressGain *
    (Math.exp(-t) * (1 - t) + 3 * SURFACE.dentDepth * core * core / coreSquared);
  return { x: ux * slope, y: uy * slope };
}

export function glassSample(point: Point, focus: Point, strength: number, expressions: readonly SurfaceLobe[],
  presses: readonly SurfaceLobe[], fit: number, progress: number, wave?: SurfaceMap): Point {
  const slope = baseGradient(point, focus, strength);
  let x = slope.x, y = slope.y;
  for (const lobe of expressions) {
    if (!lobe[3]) continue;
    const gradient = gaussianGradient(point, lobe);
    x += gradient.x;
    y += gradient.y;
  }
  for (const press of presses) {
    if (!press[3]) continue;
    const gradient = pressGradient(point, press);
    x += gradient.x;
    y += gradient.y;
  }
  if (wave) {
    const gradient = wave(point);
    x += gradient.x;
    y += gradient.y;
  }
  const scale = fit + (1 - fit) * progress;
  return { x: point.x * scale + x * progress, y: point.y * scale + y * progress };
}

function jacobian(map: SurfaceMap, p: Point) {
  const h = SURFACE.diagnosticStep;
  const a = map({ x: p.x - h, y: p.y }), b = map({ x: p.x + h, y: p.y });
  const c = map({ x: p.x, y: p.y - h }), d = map({ x: p.x, y: p.y + h });
  const xx = (b.x - a.x) / (2 * h), yx = (b.y - a.y) / (2 * h);
  const xy = (d.x - c.x) / (2 * h), yy = (d.y - c.y) / (2 * h);
  return { xx, xy, yx, yy, determinant: xx * yy - xy * yx };
}

/** Invert the sample map at the landmark, then measure its local area Jacobian. */
export function locateSample(map: SurfaceMap, target: Point, seed: Point): Point | null {
  let point = seed;
  for (let i = 0; i < SURFACE.inverseIterations; i++) {
    const sample = map(point);
    const x = sample.x - target.x, y = sample.y - target.y;
    const error = Math.hypot(x, y);
    if (error < SURFACE.diagnosticStep) return Math.hypot(point.x, point.y) < 1 ? point : null;
    const { xx, xy, yx, yy, determinant } = jacobian(map, point);
    if (Math.abs(determinant) < SURFACE.diagnosticStep) return null;
    const dx = (yy * x - xy * y) / determinant, dy = (xx * y - yx * x) / determinant;
    let improved = false;
    for (let step = 1; step >= 1 / 32; step /= 2) {
      const next = { x: point.x - dx * step, y: point.y - dy * step };
      if (Math.hypot(next.x, next.y) >= 1) continue;
      const projected = map(next);
      if (Math.hypot(projected.x - target.x, projected.y - target.y) >= error) continue;
      point = next;
      improved = true;
      break;
    }
    if (!improved) return null;
  }
  return null;
}

export function sampleMagnification(map: SurfaceMap, target: Point, seed: Point, fit: number): number | null {
  const point = locateSample(map, target, seed);
  if (!point) return null;
  return magnificationAt(map, point, fit);
}

export function magnificationAt(map: SurfaceMap, point: Point, fit: number): number | null {
  const { determinant } = jacobian(map, point);
  return Math.abs(determinant) > SURFACE.diagnosticStep ? fit / Math.sqrt(Math.abs(determinant)) : null;
}


export function interiorSamples(outline: readonly Point[]): Point[] {
  if (outline.length < 3) return [];
  const left = Math.min(...outline.map(p => p.x)), right = Math.max(...outline.map(p => p.x));
  const top = Math.min(...outline.map(p => p.y)), bottom = Math.max(...outline.map(p => p.y));
  const samples: Point[] = [];
  const grid = SURFACE.mouthSampleGrid;
  for (let row = 0; row < grid; row++) {
    for (let column = 0; column < grid; column++) {
      const x = left + (right - left) * (column + .5) / grid;
      const y = top + (bottom - top) * (row + .5) / grid;
      let inside = false;
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i]!, b = outline[(i + 1) % outline.length]!;
        if ((a.y > y) !== (b.y > y) && x < a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y)) inside = !inside;
      }
      if (inside) samples.push({ x, y });
    }
  }
  return samples;
}
