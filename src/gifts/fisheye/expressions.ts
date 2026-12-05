import type { Point, Stage } from '../../shared/stage.ts';
import { EMPTY_LOBE, type SurfaceLobe, type SurfaceMap } from './surface.ts';
import { projectOnBase } from './poke-projection.ts';
import type { PerceptionResult } from '../../vision.ts';
import { FACE_EXPRESSION_WARP as CONFIG, SURFACE, type FisheyeParameter } from './config.ts';

type Options = Readonly<Record<FisheyeParameter, number>>;
type FaceCoefficients = PerceptionResult['expressions'];

class ExpressionSpring {
  value = 0;
  private velocity = 0;

  update(target: number, dt: number, hz: number, damping: number): number {
    // Exact underdamped step for a constant target over this frame.
    const omega = 2 * Math.PI * hz;
    const decayRate = damping * omega;
    const frequency = omega * Math.sqrt(1 - damping * damping);
    const offset = this.value - target;
    const sine = Math.sin(frequency * dt), cosine = Math.cos(frequency * dt);
    const decay = Math.exp(-decayRate * dt);
    const v = this.velocity;
    this.value = target + decay * (offset * cosine + (v + decayRate * offset) / frequency * sine);
    this.velocity = decay * (v * cosine - (decayRate * v + omega * omega * offset) / frequency * sine);
    if (target === 0 && Math.abs(this.value) < CONFIG.restThreshold && Math.abs(this.velocity) < CONFIG.restThreshold) {
      this.value = this.velocity = 0;
    }
    return this.value;
  }
}

function expressionTargets(expressions: FaceCoefficients, options: Options) {
  const scores = expressions.calibrated ? expressions.relative : {};
  const brow = (scores.browInnerUp ?? 0) * CONFIG.browToEye;
  return {
    jaw: (scores.jawOpen ?? 0) * options.jawBulge,
    leftEye: Math.max(scores.eyeWideLeft ?? 0, brow) * options.eyeBulge,
    rightEye: Math.max(scores.eyeWideRight ?? 0, brow) * options.eyeBulge,
    pucker: (scores.mouthPucker ?? 0) * options.puckerBulge,
    angry: ((scores.browDownLeft ?? 0) + (scores.browDownRight ?? 0)) / 2 * -options.angryPinch,
  };
}

type Face = PerceptionResult['faceLandmarks'][number];


function center(face: Face, indices: readonly number[]): Point | null {
  let x = 0, y = 0;
  for (const index of indices) {
    const point = face[index];
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
    x += point.x;
    y += point.y;
  }
  return { x: x / indices.length, y: y / indices.length };
}

export class FisheyeExpressions {
  private readonly jaw = new ExpressionSpring();
  private readonly leftEye = new ExpressionSpring();
  private readonly rightEye = new ExpressionSpring();
  private readonly pucker = new ExpressionSpring();
  private readonly angry = new ExpressionSpring();
  private lastFace: Face | undefined;

  update(perception: Pick<PerceptionResult, 'faceLandmarks' | 'expressions'>, stage: Stage, fit: number, inner: number,
    deltaMs: number, options: Options, baseMap: SurfaceMap = point => point, includeDiagnostics = true) {
    const face = perception.faceLandmarks[0];
    if (face) this.lastFace = face;
    const dt = deltaMs / 1000;
    const targets = expressionTargets(perception.expressions, options);
    const integrate = (spring: ExpressionSpring, target: number) =>
      spring.update(face ? target : 0, dt, options.expressionHz, options.expressionDamping);
    const jaw = integrate(this.jaw, targets.jaw);
    const leftEye = integrate(this.leftEye, targets.leftEye);
    const rightEye = integrate(this.rightEye, targets.rightEye);
    const pucker = integrate(this.pucker, targets.pucker);
    const angry = integrate(this.angry, targets.angry);

    const source = stage.crop;
    const unit = fit / (inner * Math.min(stage.width, stage.height));
    // Convert camera points into the same unwarped sample space as the shader.
    const project = (point: Point): Point => ({
      x: ((point.x * source.sourceWidth - source.x) / source.width - 0.5) * stage.width * unit,
      y: ((point.y * source.sourceHeight - source.y) / source.height - 0.5) * stage.height * unit,
    });
    const pairDistance = ([a, b]: readonly [number, number]): number => {
      const first = this.lastFace && center(this.lastFace, [a]);
      const second = this.lastFace && center(this.lastFace, [b]);
      if (!first || !second) return 0;
      const start = project(first), end = project(second);
      return Math.hypot(start.x - end.x, start.y - end.y);
    };
    const faceWidth = Math.max(pairDistance(CONFIG.cheekPair), pairDistance(CONFIG.verticalPair) * CONFIG.verticalWidthRatio);
    const lobe = (anchors: readonly number[], radius: number, strength: number): SurfaceLobe => {
      if (!this.lastFace || !faceWidth || !strength) return EMPTY_LOBE;
      const anchor = center(this.lastFace, anchors);
      if (!anchor) return EMPTY_LOBE;
      const point = projectOnBase(project(anchor), baseMap);
      return point ? [point.x, point.y, radius * faceWidth, strength * SURFACE.expressionGain] : EMPTY_LOBE;
    };
    const mouth = includeDiagnostics && face ? center(face, CONFIG.mouth) : null;
    const outline = includeDiagnostics && face ? CONFIG.mouthOutline.map(index => face[index]) : [];
    const mouthOutline = outline.length && outline.every(point => point && Number.isFinite(point.x) && Number.isFinite(point.y))
      ? outline.map(point => project(point!))
      : [];
    return {
      mouthOutline,
      mouthSample: mouth ? project(mouth) : null,
      jaw: lobe(CONFIG.mouth, options.jawRadius, jaw),
      leftEye: lobe(CONFIG.leftEye, options.eyeRadius, leftEye),
      rightEye: lobe(CONFIG.rightEye, options.eyeRadius, rightEye),
      pucker: lobe(CONFIG.lips, options.puckerRadius, pucker),
      angry: lobe(CONFIG.face, options.angryRadius, angry),
      diagnostics: {
        'Open mouth bulge': jaw, 'Left eye bulge': leftEye, 'Right eye bulge': rightEye,
        'Lip bulge': pucker, 'Angry face shrink': angry,
      },
    };
  }
}
