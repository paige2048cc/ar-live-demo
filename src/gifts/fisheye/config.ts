import type { GiftParameter, ParameterValue } from '../types.ts';

const settings = [
  { id: 'strength', label: 'Fisheye strength', default: 0.90, min: 0, max: 2, step: 0.05 },
  { id: 'likesForMax', label: 'Likes for maximum fisheye', default: 14, min: 4, max: 100, step: 1 },
  { id: 'likePeakStrength', label: 'Fisheye strength at maximum likes', default: 8, min: 2, max: 9, step: 0.1 },
  { id: 'likeSmoothingMs', label: 'Like boost smoothing (ms)', default: 260, min: 80, max: 800, step: 10 },
  { id: 'trackingMs', label: 'Face smoothing (ms)', default: 270, min: 20, max: 600, step: 10 },
  { id: 'rimWidth', label: 'Rim width', default: 0.045, min: 0.045, max: 0.16, step: 0.005 },
  { id: 'framingPadding', label: 'Framing margin', default: 0.05, min: 0, max: 0.25, step: 0.01 },
  { id: 'vignette', label: 'Edge shading', default: 0.14, min: 0, max: 0.65, step: 0.01 },
  { id: 'glare', label: 'Reflection brightness', default: 0.15, min: 0, max: 0.5, step: 0.01 },
  { id: 'enterMs', label: 'Entrance (ms)', default: 620, min: 150, max: 1600, step: 10 },
  { id: 'exitMs', label: 'Exit (ms)', default: 520, min: 150, max: 1600, step: 10 },
  { id: 'rebound', label: 'Entrance rebound', default: 0.08, min: 0, max: 0.24, step: 0.01 },
  { id: 'waveSpeed', label: 'Wave speed', default: 0.32, min: 0.08, max: 0.46, step: 0.01 },
  { id: 'waveDamping', label: 'Wave damping', default: 0.042, min: 0.015, max: 0.16, step: 0.001 },
  { id: 'waveRestoring', label: 'Wave return force', default: 0.018, min: 0.004, max: 0.09, step: 0.001 },
  { id: 'waveRefraction', label: 'Wave refraction', default: 0.045, min: 0, max: 0.12, step: 0.005 },
  { id: 'testPressX', label: 'Test press X', default: -0.25, min: -0.9, max: 0.9, step: 0.05 },
  { id: 'testPressY', label: 'Test press Y', default: 0, min: -0.9, max: 0.9, step: 0.05 },
  { id: 'testPressRadius', label: 'Test press radius', default: 0.24, min: 0.07, max: 0.6, step: 0.01 },
  { id: 'testPressDepth', label: 'Test press depth', default: 0.28, min: 0.03, max: 0.65, step: 0.01 },
  { id: 'jawBulge', label: 'Open mouth bulge', default: 0.68, min: 0, max: 0.75, step: 0.01 },
  { id: 'eyeBulge', label: 'Wide eye bulge', default: 0.50, min: 0, max: 0.75, step: 0.01 },
  { id: 'puckerBulge', label: 'Pucker bulge', default: 0.60, min: 0, max: 0.75, step: 0.01 },
  { id: 'angryPinch', label: 'Angry face shrink', default: 0.65, min: 0, max: 1, step: 0.01 },
  { id: 'jawRadius', label: 'Open mouth radius', default: 0.31, min: 0.15, max: 0.65, step: 0.01 },
  { id: 'eyeRadius', label: 'Wide eye radius', default: 0.16, min: 0.08, max: 0.35, step: 0.01 },
  { id: 'puckerRadius', label: 'Pucker radius', default: 0.19, min: 0.08, max: 0.48, step: 0.01 },
  { id: 'angryRadius', label: 'Angry face radius', default: 0.67, min: 0.35, max: 1, step: 0.01 },
  { id: 'expressionHz', label: 'Expression spring frequency (Hz)', default: 3.6, min: 1, max: 8, step: 0.1 },
  { id: 'expressionDamping', label: 'Expression spring damping', default: 0.60, min: 0.37, max: 0.95, step: 0.01 },
  { id: 'pokeDwellMs', label: 'Poke still time (ms)', default: 150, min: 80, max: 600, step: 10 },
  { id: 'pokeDwellRadius', label: 'Poke still tolerance (palm lengths)', default: 0.21, min: 0.04, max: 0.35, step: 0.01 },
  { id: 'pokeApproachMs', label: 'Poke approach window (ms)', default: 220, min: 100, max: 440, step: 10 },
  { id: 'pokeApproachGrowth', label: 'Poke palm growth threshold', default: 0.10, min: 0.06, max: 0.4, step: 0.01 },
  { id: 'pokeSmoothingMs', label: 'Poke spring time constant (ms)', default: 120, min: 30, max: 350, step: 5 },
  { id: 'pokeReleaseMs', label: 'Poke release confirmation (ms)', default: 280, min: 120, max: 500, step: 10 },
  { id: 'pokeLostMs', label: 'Poke tracking grace (ms)', default: 1100, min: 400, max: 1800, step: 10 },
  { id: 'pokeFarPalm', label: 'Poke far palm size', default: 0.10, min: 0.04, max: 0.17, step: 0.01 },
  { id: 'pokeNearPalm', label: 'Poke near palm size', default: 0.32, min: 0.19, max: 0.60, step: 0.01 },
  { id: 'pokeRadius', label: 'Poke lens radius', default: 0.24, min: 0.10, max: 0.36, step: 0.005 },
  { id: 'pokeRadiusGrowth', label: 'Poke lens radius growth', default: 0.22, min: 0, max: 0.34, step: 0.01 },
  { id: 'pokeMagnification', label: 'Poke lens strength', default: 0.50, min: 0.10, max: 0.74, step: 0.01 },
  { id: 'pokeMagnificationGrowth', label: 'Poke lens strength growth', default: 0.36, min: 0, max: 0.52, step: 0.01 },
  { id: 'pokeCenterOffset', label: 'Poke center offset', default: 0.35, min: 0, max: 0.8, step: 0.01 },
  { id: 'pokeReleaseWaveDepth', label: 'Poke release wave depth', default: 0.15, min: 0, max: 0.45, step: 0.01 },
] as const;

export const FISHEYE_NUMERIC_PARAMETERS = settings.map(setting => ({ ...setting, kind: 'number' as const }));

export const POKE_TRIGGERS = [
  { id: 'pokeByApproach', label: 'Poke on approach', kind: 'boolean', default: true },
  { id: 'pokeByDwell', label: 'Poke on still fingertip', kind: 'boolean', default: true },
  { id: 'pokeDeformation', label: 'Finger press deformation', kind: 'boolean', default: true },
] as const satisfies readonly GiftParameter[];

export const FISHEYE_PARAMETERS = [...FISHEYE_NUMERIC_PARAMETERS, ...POKE_TRIGGERS] satisfies readonly GiftParameter[];
export type FisheyeParameter = typeof settings[number]['id'];

const defaults = new Map(settings.map(({ id, default: value }) => [id, value]));

export function fisheyeParameter(parameters: Readonly<Record<string, ParameterValue>>, id: FisheyeParameter): number {
  const value = parameters[id];
  return typeof value === 'number' ? value : defaults.get(id)!;
}

export const FISHEYE = {
  durationMs: 30_000,
  radius: 0.479,
  fullscreenRadius: 0.64,
  background: [0.045, 0.046, 0.055],
  rimColor: [0.92, 0.09, 0.105],
} as const;

export const RENDER_BUDGET = {
  windowMs: 1000,
  minFps: 42,
  slowWindows: 2,
  maxFrameGapMs: 250,
  reducedRenderScale: 0.75,
  reducedResolution: 32,
  reducedStepMs: 1000 / 60,
} as const;

export const HEIGHT_FIELD = {
  resolution: 64,
  stepMs: 1000 / 120,
  maxStepsPerFrame: 8,
  restThreshold: 0.0001,
} as const;


// Landmark indices use MediaPipe's anatomical left/right. Positions stay in
// original-camera coordinates until projection into the shader's source space.
export const FACE_EXPRESSION_WARP = {
  restThreshold: 0.0001,
  mouth: [13, 14, 61, 291],
  mouthOutline: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
  lips: [13, 14],
  leftEye: [362, 263, 386, 374],
  rightEye: [33, 133, 159, 145],
  face: [234, 454, 10, 152],
  cheekPair: [234, 454],
  verticalPair: [10, 152],
  verticalWidthRatio: 0.78,
  browToEye: 0.68,
} as const;


export const HAND_POKE = {
  index: [5, 6, 7, 8],
  foldedFingers: [[9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]],
  thumb: [1, 2, 3, 4],
  indexReach: 0.81,
  releaseReach: 0.69,
  releaseTipMotion: 0.27,
  releaseMaxSampleGapMs: 240,
  curledFingerCosine: 0.85,
  thumbBendCosine: 0.66,
  tuckedThumbPalmRatio: 0.94,
  handednessPenalty: 0.24,
  maxTrackDistance: 0.45,
  releaseWaveRadiusRatio: 0.64,
  minProjectedDirection: 0.05,
} as const;


export const SURFACE = {
  textureEdgeWidth: 0.12,
  textureRimLimit: 0.45,
  baseTilt: 0.42,
  maxBaseSlope: 0.72,
  expressionGain: 0.65,
  shellCurvature: 0.70,
  pressDepthGain: 1.9,
  pressDepthKnee: 1.2,
  nearPressDepthMultiplier: 2,
  postInversionCompliance: 0.36,
  complianceRamp: 0.13,
  bucklingCurvatureRatio: 1.06,
  bucklingRamp: 0.13,
  maxBucklingAmplitude: 0.82,
  pressSpread: 1.65,
  crossFingerMetric: 1.24,
  rimSupportWidth: 0.45,
  pressReflectionScale: 0.18,
  pressCenterLimit: 0.985,
  diagnosticsIntervalMs: 100,
  mouthSampleGrid: 5,
  diagnosticStep: 0.0005,
  inverseIterations: 14,
} as const;
