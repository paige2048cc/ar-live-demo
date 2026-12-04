import type { GiftParameter, ParameterValue } from '../types.ts';

/** All gift tuning; heavyweight rendering and image resources remain lazy. */
export const XRAY = {
  durationMs: 30_000, fadeMs: 650, maskOpacity: 0.1, glowIntensity: 1.45,
  smoothingMs: 48, reacquireMs: 220, jumpDistance: 0.22,
  lensFactor: 1.1, lensSoftness: 0.48, easterEggProbability: 0.1,
  edgePower: 1.25, coreAlpha: 0.12, rimAlpha: 1.15,
  coreColor: [0.72, 0.90, 1.0], rimColor: [1.0, 1.0, 1.0], maskColor: [3, 17, 24],
  maskFingerWidth: 0.16, depthScale: 1,
  metadataUrl: '/assets/xray/hand.json', binaryUrl: '/assets/xray/hand.bin',
  expressionWindowMs: 300, faceGraceMs: 500, faceSmoothingMs: 55,
  winkClosed: 0.65, winkOpen: 0.28, winkHoldMs: 150, winkMaxGapMs: 200, winkBurstMs: 2000,
  emojiAlpha: 0.76, emojiPopMs: 260, emojiGlow: 12, emojiRasterSize: 256,
  scanlineGap: 4, scanlineAlpha: 0.065, lensOutline: '#b7ecff', lensLineWidth: 1.2,
  dropLifetimeMs: 2400, dropFadeMs: 700, dropGravity: 1500, dropBounce: 0.52,
  dropWallBounce: 0.6, dropFriction: 0.78, dropSpeed: 65, dropSpin: 1.8, maxDrops: 8,
  expressionThresholds: {smile: 0.35, jawOpen: 0.45, browDown: 0.25, mouthPucker: 0.6},
} as const;
export const XRAY_PARAMETERS: readonly GiftParameter[] = [
  {id:'lensFactor', label:'Lens radius factor', kind:'number', default:XRAY.lensFactor, min:0.3, max:2.5, step:0.05},
  {id:'lensSoftness', label:'Lens edge softness', kind:'number', default:XRAY.lensSoftness, min:0, max:1, step:0.01},
  {id:'easterEggProbability', label:'Easter egg probability', kind:'number', default:XRAY.easterEggProbability, min:0, max:1, step:0.01},
  {id:'maskOpacity', label:'Hand mask opacity', kind:'number', default:XRAY.maskOpacity, min:0, max:0.6, step:0.01},
  {id:'glowIntensity', label:'Bone glow intensity', kind:'number', default:XRAY.glowIntensity, min:0, max:3, step:0.05},
  {id:'durationMs', label:'Mode duration (ms)', kind:'number', default:XRAY.durationMs, min:1000, max:120000, step:1000},
];
export function xrayParameter(values: Readonly<Record<string, ParameterValue>>, key: 'maskOpacity' | 'glowIntensity' | 'lensFactor' | 'lensSoftness' | 'easterEggProbability'): number {
  const value = values[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : XRAY[key];
}
export function fadeOpacity(remainingMs: number): number {
  return Math.max(0, Math.min(1, remainingMs / XRAY.fadeMs));
}

// Ordered contour exported by the locked tasks-vision FaceLandmarker topology.
// Numeric topology only: effects never import/call the model.
export const FACE_OVAL = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109] as const;
export const FACE_EYE_AXIS = [33,263] as const;
export const EMOJI = {
  happy: {file:'1f604', label:'Happy'}, surprised: {file:'1f62e', label:'Surprised'},
  angry: {file:'1f620', label:'Angry'}, kiss: {file:'1f618', label:'Kiss'}, neutral: {file:'1f610', label:'Neutral'},
  clown: {file:'1f921', label:'Clown'}, poop: {file:'1f4a9', label:'Poop'}, alien: {file:'1f47d', label:'Alien'}, ghost: {file:'1f47b', label:'Ghost'},
} as const;
export type EmojiId = keyof typeof EMOJI;
export const EASTER_EGGS: readonly EmojiId[] = ['clown','poop','alien','ghost'];
