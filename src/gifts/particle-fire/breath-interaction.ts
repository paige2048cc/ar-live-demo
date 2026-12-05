import { BlowDetector, type BlowPhase, type BreathInput } from '../../experiments/particle-fire/blow.ts';
import type { Point } from '../../shared/stage.ts';
import { BREATH, HAND_FIRE } from './config.ts';
import type { HandFlame } from './hand-interaction.ts';

export interface BreathMouth {
  readonly position: Point;
  readonly score: number;
  readonly scale: number;
}
export interface BreathWind {
  readonly mouth: Point;
  readonly direction: Point;
  readonly strength: number;
  readonly flame: HandFlame;
}

export class BreathInteraction {
  readonly detector = new BlowDetector();
  private target: HandFlame | null = null;
  private evidenceAt = -Infinity;
  private wind: BreathWind | null = null;
  private mode: BreathInput['mode'] | undefined;
  phase: BlowPhase = 'idle';
  extinguished = 0;

  update(now: number, elapsed: number, dt: number, mouth: BreathMouth | null, input: BreathInput | undefined,
    flames: readonly HandFlame[], extinguish: (flame: HandFlame) => void): BreathWind | null {
    if (input?.mode !== this.mode) {
      this.reset();
      this.mode = input?.mode;
    }
    const candidates = mouth ? flames.map(flame => ({
      flame,
      dx: flame.anchor.x - mouth.position.x,
      dy: flame.anchor.y - mouth.position.y,
    })).filter(({flame, dx, dy}) =>
      elapsed - flame.lastSeenAt <= HAND_FIRE.lostHoldMs &&
      dy >= -mouth.scale * 0.35 && Math.hypot(dx, dy) <= mouth.scale * BREATH.range,
    ) : [];
    if (now - this.evidenceAt >= BREATH.releaseMs) this.target = null;
    const candidate = this.target
      ? candidates.find(({flame}) => flame === this.target)
      : candidates.sort((a, b) => Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy))[0];
    this.phase = input && mouth && (candidate || this.target)
      ? this.detector.update(now, mouth.score, input.audio, input.mode === 'gesture') : 'idle';
    const influenced = input && mouth && candidate && this.phase !== 'idle'
      && (input.mode !== 'gesture' || this.phase === 'confirmed');
    // Keep an extinguished or briefly occluded target locked until the blow ends.
    if (this.phase !== 'idle') this.evidenceAt = now;
    if (influenced) {
      this.target = candidate.flame;
      const distance = Math.hypot(candidate.dx, candidate.dy);
      const direction = distance > 3 ? { x: candidate.dx / distance, y: candidate.dy / distance } : { x: 0, y: -1 };
      const strength = input.mode === 'gesture' ? 0.55
        : Math.min(1, 0.4 + (input.audio?.strength ?? 0) * 0.75);
      this.wind = { mouth: mouth.position, direction, strength, flame: candidate.flame };
    } else if (this.wind) {
      const strength = this.wind.strength * Math.exp(-dt * 17);
      this.wind = strength > 0.025 && flames.includes(this.wind.flame) ? { ...this.wind, strength } : null;
    }

    for (const flame of flames) {
      if (influenced && candidate.flame === flame && this.phase === 'confirmed') {
        flame.heat = Math.max(0, flame.heat - dt * this.wind!.strength / BREATH.extinguishSeconds);
        if (flame.heat === 0) {
          this.extinguished++;
          extinguish(flame);
        }
      } else {
        flame.heat = Math.min(1, flame.heat + dt * BREATH.recoveryPerSecond);
      }
    }
    return this.wind;
  }

  reset(): void {
    this.detector.reset();
    this.target = null;
    this.evidenceAt = -Infinity;
    this.wind = null;
    this.phase = 'idle';
  }
}
