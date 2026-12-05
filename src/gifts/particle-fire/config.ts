export const FIRE = {
  durationMs: 30_000,
  fadeOutMs: 900,
  lookHoldMs: 200,
  lookFadeMs: 260,
  poseSmoothingMs: 45,
  dustLimit: 850,
  dustPerSecond: 680,
  rampInMs: 720,
} as const;

export const DUST_COLORS = ['#c8fdff', '#a9dfed', '#ecffb7', '#fff5ae', '#ffbc91'] as const;

export const HAND_FIRE = {
  touchMs: 105,
  tipDeadZone: 0.025,
  tipWakeMs: 145,
  lostHoldMs: 140,
  lostFadeMs: 360,
  sampleGapMs: 250,
  transferMs: 430,
  dustLimit: 420,
} as const;

export const BREATH = {
  range: 1.22,
  releaseMs: 105,
  extinguishSeconds: 0.66,
  recoveryPerSecond: 0.85,
} as const;
