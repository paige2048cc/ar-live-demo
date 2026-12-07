import type { CropRegion, Point } from '../../shared/stage.ts';
import { SURFACE } from './config.ts';

export type SurfaceLobe = readonly [x: number, y: number, radius: number, strength: number];
export const EMPTY_LOBE: SurfaceLobe = [0, 0, 1, 0];
export interface SurfacePress {
  readonly lobe: SurfaceLobe;
  readonly axis: Point;
  readonly buckling: number;
}
export type SurfaceMap = (point: Point) => Point;

/** Fit the mirror to the available camera pixels using one scale on both axes. */
export function cameraFit(inner: number, aspect: Point, crop: CropRegion, padding: number): number {
  const nominal = inner / (Math.hypot(aspect.x, aspect.y) * .5 * (1 + padding));
  const sourceSpan = Math.max(crop.width / (aspect.x * crop.sourceWidth),
    crop.height / (aspect.y * crop.sourceHeight));
  // Keep the undeformed rim inside the camera texture before adding local warps.
  return Math.max(nominal, inner * sourceSpan / SURFACE.textureRimLimit);
}

/** Soft shoulder in physical camera UV space. The derivative at the knee is one. */
export function boundedCameraUv(value: number, progress: number): number {
  const width = SURFACE.textureEdgeWidth * Math.max(0, Math.min(1, progress));
  if (!width) return value;
  const center = value - .5;
  const edge = .5 - width;
  const distance = Math.max(0, Math.abs(center) - edge);
  if (!distance) return value;
  const t = distance / width;
  return .5 + Math.sign(center) * (edge + distance / Math.hypot(1, t));
}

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

vec3 rimSupport(vec2 point) {
  float t = clamp((1.0 - dot(point, point)) / ${SURFACE.rimSupportWidth}, 0.0, 1.0);
  // Height and outward slope are both zero at the clamped rim.
  return vec3(t * t * (3.0 - 2.0 * t), -12.0 * t * (1.0 - t) * point / ${SURFACE.rimSupportWidth});
}

vec2 pressGradient(vec2 point, vec4 press, vec3 shape, vec3 support) {
  vec2 axis = shape.xy;
  if (press.w <= 0.0 || support.x <= 0.0) return vec2(0.0);
  vec2 delta = point - press.xy;
  vec2 across = vec2(-axis.y, axis.x);
  vec2 oriented = delta + (${SURFACE.crossFingerMetric} - 1.0) * dot(delta, across) * across;
  float radius = press.z * ${SURFACE.pressSpread};
  float falloff = 1.0 - dot(delta, oriented) / (radius * radius);
  if (falloff <= 0.0) return vec2(0.0);
  float shoulder = press.w * falloff * falloff;
  float height = -shoulder * radius * radius * falloff / 6.0;
  vec2 slope = shoulder * oriented;
  if (shape.z > 0.0) {
    // The lowest added non-axisymmetric mode is a three-lobed ridge.
    // Evaluate its polynomial and gradient in the hand's local basis.
    float u = dot(delta, axis) / radius;
    float v = dot(delta, across) / radius;
    float mode = u * (u * u - 3.0 * v * v);
    vec2 modeGradient = (3.0 * (u * u - v * v) * axis - 6.0 * u * v * across) / radius;
    slope = slope * (1.0 + shape.z * mode) + height * shape.z * modeGradient;
    height *= 1.0 + shape.z * mode;
  }
  return slope * support.x + height * support.yz;
}

vec2 reflectedTilt(vec2 slope) {
  // XY of reflect(vec3(0,0,-1), normalize(vec3(-slope,1))).
  return -2.0 * slope / (1.0 + dot(slope, slope));
}

vec2 pressReflection(vec2 point, vec2 localSlope, vec2 loadSlope) {
  vec2 unloadedNormalSlope = localSlope - point * ${SURFACE.shellCurvature};
  return ${SURFACE.pressReflectionScale} *
    (reflectedTilt(unloadedNormalSlope + loadSlope) - reflectedTilt(unloadedNormalSlope));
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

function edgeSupport(point: Point): number {
  return Math.max(0, Math.min(1, (1 - point.x ** 2 - point.y ** 2) / SURFACE.rimSupportWidth));
}

function nearPressScale(proximity: number): number {
  const near = Math.min(1, Math.max(0, proximity));
  const ramp = near ** 3 * (4 - 3 * near);
  return 1 + (SURFACE.nearPressDepthMultiplier - 1) * ramp;
}

export function pressFootprintRadius(radius: number, proximity: number): number {
  // For a shallow spherical cap, the affected radius scales with the
  // square root of indentation at fixed curvature.
  return radius * Math.sqrt(nearPressScale(proximity));
}

export function pressDepth(strength: number, center: Point = { x: 0, y: 0 }, proximity = 0): number {
  const elasticDepth = SURFACE.pressDepthGain * strength / (SURFACE.pressDepthKnee + strength);
  const t = edgeSupport(center);
  const supportedCurvature = elasticDepth * t * t * (3 - 2 * t) * (1 + SURFACE.crossFingerMetric) / 2;
  const excess = Math.max(0, supportedCurvature - SURFACE.shellCurvature);
  // A reversed patch becomes more compliant under additional load. The
  // smooth, bounded term leaves the original light-press response intact.
  const depth = elasticDepth + SURFACE.postInversionCompliance * excess ** 2 / (excess ** 2 + SURFACE.complianceRamp ** 2);
  return depth * nearPressScale(proximity);
}

export function pressBuckling(depth: number, center: Point): number {
  const t = edgeSupport(center);
  const supportedCurvature = depth * t * t * (3 - 2 * t) * (1 + SURFACE.crossFingerMetric) / 2;
  const excess = Math.max(0, supportedCurvature - SURFACE.shellCurvature * SURFACE.bucklingCurvatureRatio);
  return SURFACE.maxBucklingAmplitude * excess ** 2 / (excess ** 2 + SURFACE.bucklingRamp ** 2);
}

export function pressSurface(point: Point, press: SurfacePress): { height: number; gradient: Point } {
  const [x, y, size, depth] = press.lobe;
  const t = edgeSupport(point);
  const support = t * t * (3 - 2 * t);
  const dx = point.x - x, dy = point.y - y;
  const across = dx * -press.axis.y + dy * press.axis.x;
  const ux = dx - (SURFACE.crossFingerMetric - 1) * across * press.axis.y;
  const uy = dy + (SURFACE.crossFingerMetric - 1) * across * press.axis.x;
  const radius = size * SURFACE.pressSpread;
  const falloff = 1 - (dx * ux + dy * uy) / (radius * radius);
  if (depth <= 0 || support <= 0 || falloff <= 0) return { height: 0, gradient: { x: 0, y: 0 } };
  const shoulder = depth * falloff ** 2;
  let height = -shoulder * radius ** 2 * falloff / 6;
  let slopeX = shoulder * ux, slopeY = shoulder * uy;
  if (press.buckling > 0) {
    const u = (dx * press.axis.x + dy * press.axis.y) / radius;
    const v = across / radius;
    const amplitude = 1 + press.buckling * u * (u * u - 3 * v * v);
    const alongSlope = 3 * (u * u - v * v) / radius, acrossSlope = -6 * u * v / radius;
    const modeX = alongSlope * press.axis.x - acrossSlope * press.axis.y;
    const modeY = alongSlope * press.axis.y + acrossSlope * press.axis.x;
    slopeX = slopeX * amplitude + height * press.buckling * modeX;
    slopeY = slopeY * amplitude + height * press.buckling * modeY;
    height *= amplitude;
  }
  const boundarySlope = -12 * t * (1 - t) / SURFACE.rimSupportWidth;
  return {
    height: height * support,
    gradient: {
      x: slopeX * support + height * boundarySlope * point.x,
      y: slopeY * support + height * boundarySlope * point.y,
    },
  };
}

/** Mean of the normal curvatures in the shallow-shell approximation. */
export function pressMeanCurvature(point: Point, presses: readonly SurfacePress[]): number {
  const h = SURFACE.diagnosticStep;
  let sum = -SURFACE.shellCurvature;
  for (const press of presses) {
    const left = pressSurface({ x: point.x - h, y: point.y }, press).gradient;
    const right = pressSurface({ x: point.x + h, y: point.y }, press).gradient;
    const top = pressSurface({ x: point.x, y: point.y - h }, press).gradient;
    const bottom = pressSurface({ x: point.x, y: point.y + h }, press).gradient;
    sum += (right.x - left.x + bottom.y - top.y) / (4 * h);
  }
  return sum;
}

function reflectedTilt(slope: Point): Point {
  const factor = -2 / (1 + slope.x ** 2 + slope.y ** 2);
  return { x: slope.x * factor, y: slope.y * factor };
}

export function glassSample(point: Point, focus: Point, strength: number, expressions: readonly SurfaceLobe[],
  presses: readonly SurfacePress[], fit: number, progress: number, wave?: SurfaceMap): Point {
  const base = baseGradient(point, focus, strength);
  let x = 0, y = 0;
  for (const lobe of expressions) {
    if (!lobe[3]) continue;
    const gradient = gaussianGradient(point, lobe);
    x += gradient.x;
    y += gradient.y;
  }
  if (wave) {
    const gradient = wave(point);
    x += gradient.x;
    y += gradient.y;
  }
  let pressX = 0, pressY = 0;
  for (const press of presses) {
    const { gradient } = pressSurface(point, press);
    pressX += gradient.x;
    pressY += gradient.y;
  }
  if (pressX || pressY) {
    const normalSlope = { x: x - point.x * SURFACE.shellCurvature, y: y - point.y * SURFACE.shellCurvature };
    const before = reflectedTilt(normalSlope);
    const after = reflectedTilt({ x: normalSlope.x + pressX, y: normalSlope.y + pressY });
    x += SURFACE.pressReflectionScale * (after.x - before.x);
    y += SURFACE.pressReflectionScale * (after.y - before.y);
  }
  const scale = fit + (1 - fit) * progress;
  return { x: point.x * scale + (x + base.x) * progress, y: point.y * scale + (y + base.y) * progress };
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
