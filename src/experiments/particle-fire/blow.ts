export interface BreathAudio {
  readonly timestampMs: number;
  readonly onsetMs: number | null;
  readonly strength: number;
  readonly levelDb: number;
  readonly floorDb: number;
  readonly flatness: number;
}

export interface BreathInput {
  readonly mode: 'audio' | 'gesture';
  readonly audio: BreathAudio | null;
}

export type BlowPhase = 'idle' | 'preview' | 'confirmed';

const PREVIEW_AUDIO = 0.25;
const CONFIRM_AUDIO = 0.5;
const CONFIRM_MS = 95;
const GESTURE_MS = 550;
const RELEASE_MS = 85;

export class BlowDetector {
  private lastEvidence = -Infinity;
  private strongSince: number | null = null;
  private confirmed = false;
  private mouthActive = false;
  previews = 0;
  confirmations = 0;
  lastFeedbackMs: number | null = null;
  lastConfirmationMs: number | null = null;

  reset(): void {
    this.lastEvidence = -Infinity;
    this.strongSince = null;
    this.confirmed = false;
    this.mouthActive = false;
  }

  clearResults(): void {
    this.reset();
    this.previews = this.confirmations = 0;
    this.lastFeedbackMs = this.lastConfirmationMs = null;
  }

  update(now: number, mouth: number, audio: BreathAudio | null, gestureOnly: boolean): BlowPhase {
    if (now - this.lastEvidence >= RELEASE_MS) {
      this.strongSince = null;
      this.confirmed = false;
    }
    this.mouthActive = mouth >= (this.mouthActive ? 0.32 : 0.45);
    const freshAudio = audio && now - audio.timestampMs <= 65 ? audio : null;
    const strength = freshAudio?.strength ?? 0;
    if (!this.mouthActive || (!gestureOnly && strength < PREVIEW_AUDIO)) {
      this.strongSince = null;
      return 'idle';
    }
    const newAttempt = now - this.lastEvidence >= RELEASE_MS;
    this.lastEvidence = now;
    if (newAttempt) {
      this.previews++;
      this.lastFeedbackMs = null;
      this.lastConfirmationMs = null;
    }
    if (this.lastFeedbackMs === null && freshAudio?.onsetMs != null && !gestureOnly) {
      this.lastFeedbackMs = Math.max(0, now - freshAudio.onsetMs);
    }

    const strong = gestureOnly ? mouth >= 0.55 : strength >= CONFIRM_AUDIO && mouth >= 0.4;
    this.strongSince = strong ? (this.strongSince ?? now) : null;
    if (!this.confirmed && this.strongSince !== null &&
        now - this.strongSince >= (gestureOnly ? GESTURE_MS : CONFIRM_MS)) {
      this.confirmed = true;
      this.confirmations++;
      this.lastConfirmationMs = freshAudio?.onsetMs != null && !gestureOnly
        ? Math.max(0, now - freshAudio.onsetMs) : null;
    }
    // Even during the release grace period, missing evidence produces no new particles.
    return this.confirmed && strong ? 'confirmed' : 'preview';
  }
}
