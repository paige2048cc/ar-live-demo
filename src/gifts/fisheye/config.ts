import type { GiftParameter, ParameterValue } from '../types.ts';

const settings = [
  { id: 'strength', label: 'Fisheye strength', default: 0.85, min: 0, max: 2, step: 0.05 },
  { id: 'trackingMs', label: 'Face smoothing (ms)', default: 130, min: 20, max: 600, step: 10 },
  { id: 'rimWidth', label: 'Rim width', default: 0.095, min: 0.045, max: 0.16, step: 0.005 },
  { id: 'framingPadding', label: 'Framing margin', default: 0.06, min: 0, max: 0.25, step: 0.01 },
  { id: 'vignette', label: 'Edge shading', default: 0.24, min: 0, max: 0.65, step: 0.01 },
  { id: 'glare', label: 'Reflection brightness', default: 0.19, min: 0, max: 0.5, step: 0.01 },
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
] as const;

export const FISHEYE_PARAMETERS = settings.map(setting => ({ ...setting, kind: 'number' as const })) satisfies readonly GiftParameter[];
export type FisheyeParameter = typeof settings[number]['id'];

const defaults = new Map(settings.map(({ id, default: value }) => [id, value]));

export function fisheyeParameter(parameters: Readonly<Record<string, ParameterValue>>, id: FisheyeParameter): number {
  const value = parameters[id];
  return typeof value === 'number' ? value : defaults.get(id)!;
}

export const FISHEYE = {
  durationMs: 30_000,
  radius: 0.479,
  background: [0.045, 0.046, 0.055],
  rimColor: [0.92, 0.09, 0.105],
} as const;

export const HEIGHT_FIELD = {
  resolution: 64,
  stepMs: 1000 / 120,
  maxStepsPerFrame: 8,
  restThreshold: 0.0001,
  edgeFadeStart: 0.82,
} as const;


// Landmark indices use MediaPipe's anatomical left/right. Positions stay in
// original-camera coordinates until projection into the shader's source space.
export const FACE_EXPRESSION_WARP = {
  edgeFadeStart: 0.82,
  restThreshold: 0.0001,
  mouth: [13, 14, 61, 291],
  lips: [13, 14],
  leftEye: [362, 263, 386, 374],
  rightEye: [33, 133, 159, 145],
  face: [234, 454, 10, 152],
  cheekPair: [234, 454],
  verticalPair: [10, 152],
  verticalWidthRatio: 0.78,
  browToEye: 0.68,
} as const;
