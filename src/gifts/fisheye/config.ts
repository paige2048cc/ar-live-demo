import type { GiftParameter } from '../types.ts';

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
] as const;

export const FISHEYE_PARAMETERS = settings.map(setting => ({ ...setting, kind: 'number' as const })) satisfies readonly GiftParameter[];
export type FisheyeParameter = typeof settings[number]['id'];

export const FISHEYE = {
  durationMs: 30_000,
  radius: 0.479,
  background: [0.045, 0.046, 0.055],
  rimColor: [0.92, 0.09, 0.105],
} as const;
