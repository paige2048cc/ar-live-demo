import type { GiftFrame } from '../types.ts';
import { normalizedToStagePixel, type Point, type Stage } from '../../shared/stage.ts';
import type { HandObservation } from '../../vision.ts';
import { HAND_FIRE } from './config.ts';
import { headPoint, type HeadPose, type Vec3 } from './pose.ts';

const TIP_INDICES = [4, 8, 12, 16, 20] as const;
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const subtract = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
const length = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v));

interface Finger {
  readonly tip: Point;
  readonly joint: Point;
}

interface HandSample {
  readonly wrist: Point;
  readonly span: number;
  readonly fingers: readonly Finger[];
  readonly label: HandObservation['handedness'];
}

function readHand(hand: HandObservation, stage: Stage): HandSample | null {
  if (hand.landmarks.length !== 21) return null;
  const zScale = stage.crop.sourceWidth / stage.crop.width * stage.width;
  const joints: Vec3[] = [];
  for (const landmark of hand.landmarks) {
    const point = normalizedToStagePixel(landmark, stage, { clip: false });
    if (!point || !Number.isFinite(landmark.z)) return null;
    joints.push({ ...point, z: landmark.z * zScale });
  }
  const wrist = joints[0]!;
  const span = Math.max(length(wrist, joints[9]!), length(joints[5]!, joints[17]!));
  if (span < 7) return null;
  return {
    wrist, span, label: hand.handedness,
    fingers: TIP_INDICES.map(index => ({ tip: joints[index]!, joint: joints[index - 1]! })),
  };
}

export interface HandFlame {
  readonly index: number;
  readonly litAt: number;
  readonly origin: Point;
  heat: number;
  anchor: Point;
  span: number;
  lastSeenAt: number;
  reliable: Finger;
  wrist: Point;
}

interface Contact {
  at: number;
  start: Point;
}
interface DigitState {
  armed: boolean;
  contact: Contact | null;
}
export interface TrackedHand {
  sample: HandSample;
  seenAt: number;
  digits: DigitState[];
  flame: HandFlame | null;
}

function clearContacts(hand: TrackedHand): void {
  for (const digit of hand.digits) {
    digit.armed = false;
    digit.contact = null;
  }
}

export function fingertipVisibility(flame: HandFlame, now: number): number {
  return 1 - clamp((now - flame.lastSeenAt - HAND_FIRE.lostHoldMs) / HAND_FIRE.lostFadeMs, 0, 1);
}

export class HandInteraction {
  readonly hands: TrackedHand[] = [];
  private stamp = -Infinity;

  update(frame: GiftFrame, head: HeadPose | null): void {
    const now = frame.elapsedMs;
    const expiry = HAND_FIRE.lostHoldMs + HAND_FIRE.lostFadeMs;
    for (let i = this.hands.length - 1; i >= 0; i--) {
      const hand = this.hands[i]!;
      if (now - hand.seenAt >= expiry) this.hands.splice(i, 1);
      else if (hand.flame && !fingertipVisibility(hand.flame, now)) {
        hand.flame = null;
        clearContacts(hand);
      }
    }
    if (frame.perception.timestampMs === this.stamp) return;
    const gap = frame.perception.timestampMs - this.stamp;
    this.stamp = frame.perception.timestampMs;
    if (gap > HAND_FIRE.sampleGapMs) this.hands.forEach(clearContacts);

    const samples = (frame.perception.hands ?? []).map(hand => readHand(hand, frame.stage))
      .filter((hand): hand is HandSample => hand !== null);
    const pairs = this.hands.flatMap(hand => samples.map(sample => {
      const span = Math.max(hand.sample.span, sample.span);
      const travel = distance(hand.sample.wrist, sample.wrist) / span;
      const mismatch = hand.sample.label !== 'Unknown' && sample.label !== 'Unknown' && hand.sample.label !== sample.label;
      const unknownLitHand = hand.flame !== null && sample.label === 'Unknown';
      const penalty = mismatch ? 0.5 : unknownLitHand ? 0.30 : 0;
      return { hand, sample, score: travel + penalty, travel, mismatch, unknownLitHand };
    })).sort((a, b) => a.score - b.score);

    const used = new Set<HandSample>();
    const seen = new Set<TrackedHand>();
    for (const { hand, sample, travel, mismatch, unknownLitHand } of pairs) {
      // A lit hand can survive a short misclassification without donating its fire
      // to the other hand. The lit finger index stays fixed for the whole track.
      if ((mismatch && hand.flame) || travel > (mismatch || unknownLitHand ? 0.75 : 2.2) || used.has(sample) || seen.has(hand)) continue;
      used.add(sample);
      seen.add(hand);
      if (now - hand.seenAt > HAND_FIRE.lostHoldMs) clearContacts(hand);
      hand.sample = sample.label === 'Unknown' ? { ...sample, label: hand.sample.label } : sample;
      hand.seenAt = now;
      if (hand.flame) this.followFingertip(hand.flame, sample, now);
    }
    for (const sample of samples) {
      if (used.has(sample)) continue;
      if (this.hands.length === 2) {
        const missing = this.hands.findIndex(hand => !seen.has(hand) && !hand.flame);
        if (missing === -1) continue;
        this.hands.splice(missing, 1);
      }
      const hand: TrackedHand = { sample, seenAt: now, digits: sample.fingers.map(() =>
        ({ armed: false, contact: null })), flame: null };
      this.hands.push(hand);
      seen.add(hand);
    }
    for (const hand of this.hands) {
      if (!seen.has(hand) || !head || head.opacity < 1 || frame.remainingMs <= HAND_FIRE.transferMs) {
        clearContacts(hand);
      } else if (!hand.flame) {
        this.updateTips(hand, head, now);
      }
    }
  }

  private followFingertip(flame: HandFlame, sample: HandSample, now: number): void {
    const finger = sample.fingers[flame.index]!;
    const relative = distance(subtract(finger.tip, sample.wrist), subtract(flame.reliable.tip, flame.wrist));
    const localBend = distance(subtract(finger.tip, finger.joint), subtract(flame.reliable.tip, flame.reliable.joint));
    const age = now - flame.lastSeenAt;
    // A tip jumping across the hand while its neighboring joint stays put is
    // usually an occluded landmark. Hold the last credible position while it reappears.
    if (relative > sample.span * 0.49 && localBend > sample.span * 0.28) return;
    const movement = distance(finger.tip, flame.anchor);
    const unitMove = movement / sample.span;
    const follow = 1 - Math.exp(-Math.min(55, age) / (unitMove > 0.20 ? 17 : 45));
    const weight = unitMove < HAND_FIRE.tipDeadZone ? 0 : Math.min(follow, 0.83);
    flame.anchor = {
      x: flame.anchor.x + (finger.tip.x - flame.anchor.x) * weight,
      y: flame.anchor.y + (finger.tip.y - flame.anchor.y) * weight,
    };
    flame.span += (sample.span - flame.span) * 0.24;
    flame.reliable = finger;
    flame.wrist = sample.wrist;
    flame.lastSeenAt = now;
  }

  private updateTips(hand: TrackedHand, head: HeadPose, now: number): void {
    const center = headPoint(head, 0, 0.25, 0.70);
    const { span, fingers } = hand.sample;
    // Apparent hand size rejects obvious distance mismatches. Face and hand Z
    // estimates have independent origins and cannot be compared directly.
    const plausible = span / head.scale >= 0.21 && span / head.scale <= 1.16;
    let choice: { index: number; range: number } | null = null;
    for (const [i, digit] of hand.digits.entries()) {
      const tip = fingers[i]!.tip;
      const range = Math.hypot((tip.x - center.x) / (head.scale * 0.53), (tip.y - center.y) / (head.scale * 0.55));
      if (range > 1.18 || !plausible) {
        digit.contact = null;
        digit.armed = plausible && range > 1.18;
        continue;
      }
      if (!digit.armed || range > 1) { digit.contact = null; continue; }
      if (!digit.contact || distance(digit.contact.start, tip) > head.scale * 0.27) {
        digit.contact = { at: now, start: tip };
      } else if (now - digit.contact.at >= HAND_FIRE.touchMs &&
        (!choice || choice.index === 0 || (i > 0 && range < choice.range))) {
        choice = { index: i, range };
      }
    }
    if (!choice) return;
    const thumbContact = hand.digits[0]!.contact;
    if (choice.index === 0 && thumbContact && now - thumbContact.at < HAND_FIRE.touchMs * 2
      && hand.digits.slice(1).some(digit => digit.contact)) return;
    const finger = fingers[choice.index]!;
    hand.flame = {
      index: choice.index, litAt: now, lastSeenAt: now, anchor: finger.tip, heat: 1,
      reliable: finger, wrist: hand.sample.wrist, span,
      origin: { x: finger.tip.x + (center.x - finger.tip.x) * 0.31, y: finger.tip.y + (center.y - finger.tip.y) * 0.31 },
    };
    clearContacts(hand);
  }

  extinguish(flame: HandFlame): void {
    const hand = this.hands.find(tracked => tracked.flame === flame);
    if (!hand) return;
    hand.flame = null;
    clearContacts(hand);
  }

  reset(): void { this.hands.length = 0; this.stamp = -Infinity; }
}
