import { SURFACE } from './config.ts';

/** Respond early and flatten at the ceiling, without a threshold event. */
export function likeBoostTarget(likes: number, likesForMax: number): number {
  const progress = Math.min(1, Math.max(0, likes / likesForMax));
  return 1 - (1 - progress) ** 3;
}


export function fisheyeSlope(strength: number): number {
  return SURFACE.maxBaseSlope * strength / (1 + strength);
}

export function fisheyeAtBoost(base: number, peak: number, boost: number): { slope: number; strength: number } {
  const start = fisheyeSlope(base), end = fisheyeSlope(peak);
  // Interpolate in the rendered curvature, where equal steps have a more
  // similar visual effect even at high slider values.
  const slope = start + (end - start) * boost;
  return { slope, strength: slope / (SURFACE.maxBaseSlope - slope) };
}
