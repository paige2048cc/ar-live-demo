import type { GiftFrame } from '../types.ts';
import { normalizedToStagePixel, type Point, type Stage } from '../../shared/stage.ts';
import type { HandObservation } from '../../vision.ts';
import { HAND_FIRE } from './config.ts';
import { headPoint, type HeadPose, type Vec3 } from './pose.ts';

const DIGITS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]] as const;
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const length = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const clamp = (v: number, low: number, high: number): number => Math.max(low, Math.min(high, v));

export interface HandSample {
  readonly wrist: Point;
  readonly palm: Point;
  readonly span: number;
  readonly tips: readonly Point[];
  readonly open: boolean;
  readonly closed: boolean;
  readonly label: HandObservation['handedness'];
}

export function readHand(hand: HandObservation, stage: Stage): HandSample | null {
  if (hand.landmarks.length !== 21) return null;
  const zScale = stage.crop.sourceWidth / stage.crop.width * stage.width;
  const joints: Vec3[] = [];
  for (const landmark of hand.landmarks) {
    const point = normalizedToStagePixel(landmark, stage, { clip: false });
    if (!point || !Number.isFinite(landmark.z)) return null;
    joints.push({ ...point, z: landmark.z * zScale });
  }
  const wrist = joints[0]!, middle = joints[9]!;
  const knuckles = [wrist, joints[5]!, middle, joints[17]!];
  const palm = {
    x: knuckles.reduce((sum, joint) => sum + joint.x, 0) / knuckles.length,
    y: knuckles.reduce((sum, joint) => sum + joint.y, 0) / knuckles.length,
  };
  const span = Math.max(length(wrist, middle), length(joints[5]!, joints[17]!));
  if (span < 7) return null;
  const extension = DIGITS.slice(1).map(([a, b, c, d]) => {
    const base = joints[a]!, p = joints[b]!, q = joints[c]!, tip = joints[d]!;
    const path = length(base, p) + length(p, q) + length(q, tip);
    return {
      straightness: path > 2 ? length(base, tip) / path : 0.75,
      reach: length(wrist, tip) / Math.max(1, length(wrist, base)),
    };
  });
  return {
    wrist, palm, span, tips: DIGITS.map(digit => joints[digit[3]]!), label: hand.handedness,
    open: extension.filter(finger => finger.straightness > 0.83 && finger.reach > 1.20).length >= 3,
    closed: extension.filter(finger => finger.straightness < 0.74 || finger.reach < 1.09).length >= 3,
  };
}

export interface HandFlame {
  litAt: number;
  origin: Point;
}

interface Contact {
  at: number;
  start: Point;
}
interface DigitState {
  armed: boolean;
  contact: Contact | null;
  flame: HandFlame | null;
}
interface Grab {
  at: number;
  origin: Point;
  closedAt: number | null;
}
export interface TrackedHand {
  sample: HandSample;
  seenAt: number;
  digits: DigitState[];
  grab: Grab | null;
  palmFire: HandFlame | null;
}

function resetCandidates(hand: TrackedHand): void {
  hand.grab = null;
  for (const digit of hand.digits) {
    digit.armed = false;
    digit.contact = null;
  }
}

export function handVisibility(hand: TrackedHand, now: number): number {
  return 1 - clamp((now - hand.seenAt - HAND_FIRE.lostHoldMs) / HAND_FIRE.lostFadeMs, 0, 1);
}

export class HandInteraction {
  readonly hands: TrackedHand[] = [];
  private stamp = -Infinity;

  update(frame: GiftFrame, head: HeadPose | null): void {
    const now = frame.elapsedMs;
    for (let i = this.hands.length - 1; i >= 0; i--) {
      if (!handVisibility(this.hands[i]!, now)) this.hands.splice(i, 1);
    }
    if (frame.perception.timestampMs === this.stamp) return;
    const gap = frame.perception.timestampMs - this.stamp;
    this.stamp = frame.perception.timestampMs;
    if (gap > HAND_FIRE.sampleGapMs) this.hands.forEach(resetCandidates);

    const samples = (frame.perception.hands ?? []).map(hand => readHand(hand, frame.stage))
      .filter((hand): hand is HandSample => hand !== null);
    // Match both hands by proximity first. Handedness breaks close ties when wrists cross.
    const pairs = this.hands.flatMap(hand => samples.map(sample => {
      const span = Math.max(hand.sample.span, sample.span);
      const travel = distance(hand.sample.wrist, sample.wrist) / span;
      const labelMismatch = hand.sample.label !== 'Unknown' && sample.label !== 'Unknown' && hand.sample.label !== sample.label;
      return { hand, sample, score: travel + (labelMismatch ? 0.5 : 0), travel, labelMismatch };
    })).sort((a, b) => a.score - b.score);
    const used = new Set<HandSample>();
    const seen = new Set<TrackedHand>();
    for (const { hand, sample, travel, labelMismatch } of pairs) {
      if (travel > (labelMismatch ? 0.65 : 2.2) || used.has(sample) || seen.has(hand)) continue;
      used.add(sample);
      seen.add(hand);
      if (now - hand.seenAt > HAND_FIRE.lostHoldMs) resetCandidates(hand);
      const weight = clamp(1 - Math.exp(-(now - hand.seenAt) / 25), 0.5, 1);
      const smooth = (old: Point, next: Point): Point => ({
        x: old.x + (next.x - old.x) * weight,
        y: old.y + (next.y - old.y) * weight,
      });
      hand.sample = { ...sample, palm: smooth(hand.sample.palm, sample.palm),
        tips: sample.tips.map((tip, i) => smooth(hand.sample.tips[i]!, tip)) };
      hand.seenAt = now;
    }
    for (const sample of samples) {
      if (used.has(sample)) continue;
      if (this.hands.length === 2) {
        const missing = this.hands.findIndex(hand => !seen.has(hand));
        if (missing === -1) break;
        this.hands.splice(missing, 1);
      }
      const hand: TrackedHand = { sample, seenAt: now, digits: sample.tips.map(() =>
        ({ armed: false, contact: null, flame: null })), grab: null, palmFire: null };
      this.hands.push(hand);
      seen.add(hand);
    }
    for (const hand of this.hands) {
      if (!seen.has(hand) || !head || head.opacity < 1 || frame.remainingMs <= HAND_FIRE.transferMs) {
        resetCandidates(hand);
        continue;
      }
      if (this.updateGrab(hand, head, now)) {
        this.clearTipCandidates(hand);
      } else if (!hand.palmFire && !hand.digits.some(digit => digit.flame)) {
        this.updateTips(hand, head, now);
      }
    }
  }

  private clearTipCandidates(hand: TrackedHand): void {
    for (const digit of hand.digits) {
      digit.armed = false;
      digit.contact = null;
    }
  }

  private updateTips(hand: TrackedHand, head: HeadPose, now: number): void {
    const center = headPoint(head, 0, 0.25, 0.70);
    const { span, tips } = hand.sample;
    // Apparent hand size rejects obvious distance mismatches. Face and hand Z
    // estimates have independent origins and cannot be compared directly.
    const plausible = span / head.scale >= 0.21 && span / head.scale <= 1.16;
    let choice: { index: number; range: number } | null = null;
    for (const [i, digit] of hand.digits.entries()) {
      const tip = tips[i]!;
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
    // Let a concurrently arriving non-thumb finish its contact before accepting the thumb.
    if (!choice) return;
    const thumbContact = hand.digits[0]!.contact;
    if (choice.index === 0 && thumbContact && now - thumbContact.at < HAND_FIRE.touchMs * 2
      && hand.digits.slice(1).some(digit => digit.contact)) return;
    const tip = tips[choice.index]!;
    hand.digits[choice.index]!.flame = {
      litAt: now,
      origin: { x: tip.x + (center.x - tip.x) * 0.31, y: tip.y + (center.y - tip.y) * 0.31 },
    };
    this.clearTipCandidates(hand);
  }

  private updateGrab(hand: TrackedHand, head: HeadPose, now: number): boolean {
    if (hand.palmFire) return true;
    const { palm, open, closed, span } = hand.sample;
    const crown = headPoint(head, 0, -0.68, 0.08);
    const range = Math.hypot((palm.x - crown.x) / (head.scale * 0.83), (palm.y - crown.y) / (head.scale * 0.64));
    const plausible = span / head.scale >= 0.17 && span / head.scale <= 1.36;
    const overCrown = range <= 1 && palm.y <= crown.y + head.scale * 0.39;
    if (open && plausible && overCrown) {
      hand.grab = { at: now, origin: crown, closedAt: null };
      return true;
    }
    const grab = hand.grab;
    if (!grab || !plausible || range > 1.27 || now - grab.at > HAND_FIRE.grabWindowMs) {
      hand.grab = null;
      return false;
    }
    if (closed) {
      grab.closedAt ??= now;
      if (now - grab.closedAt >= HAND_FIRE.graspMs) {
        // Commit when the fist closes. Withdrawing and opening only reveal the
        // fire already in the palm, even if the hand is still by the crown.
        hand.palmFire = { litAt: now, origin: grab.origin };
        hand.grab = null;
        for (const digit of hand.digits) digit.flame = null;
      }
    } else {
      grab.closedAt = null;
    }
    return true;
  }

  reset(): void { this.hands.length = 0; this.stamp = -Infinity; }
}
