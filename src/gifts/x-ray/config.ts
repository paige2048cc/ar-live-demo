import type { GiftParameter, ParameterValue } from '../types.ts';

/** All X-Ray tuning lives here. Lens/emoji values are reserved for X2. */
export const XRAY = {
  durationMs: 30_000, fadeMs: 650, maskOpacity: 0.1, glowIntensity: 1.1,
  smoothingMs: 48, reacquireMs: 220, jumpDistance: 0.22,
  lensFactor: 1.1, lensSoftness: 0.48, easterEggProbability: 0.1,
  edgePower: 2.2, coreAlpha: 0.035, rimAlpha: 0.85,
  coreColor: [0.40, 0.78, 0.95], rimColor: [0.92, 0.99, 1.0], maskColor: [3, 17, 24],
  maskFingerWidth: 0.16, depthScale: 1,
  metadataUrl: '/assets/xray/hand.json', binaryUrl: '/assets/xray/hand.bin',
} as const;
export const XRAY_PARAMETERS: readonly GiftParameter[] = [
  {id:'maskOpacity', label:'Hand mask opacity', kind:'number', default:XRAY.maskOpacity, min:0, max:0.6, step:0.01},
  {id:'glowIntensity', label:'Bone glow intensity', kind:'number', default:XRAY.glowIntensity, min:0, max:3, step:0.05},
  {id:'durationMs', label:'Mode duration (ms)', kind:'number', default:XRAY.durationMs, min:1000, max:120000, step:1000},
];
export function xrayParameter(values: Readonly<Record<string, ParameterValue>>, key: 'maskOpacity' | 'glowIntensity'): number {
  const value = values[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : XRAY[key];
}
export function fadeOpacity(remainingMs: number): number {
  return Math.max(0, Math.min(1, remainingMs / XRAY.fadeMs));
}
