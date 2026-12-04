import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BlowDetector } from '../src/experiments/particle-fire/blow.ts';

const audio = (time, strength = 0.8, onsetMs = 100) =>
  ({ timestampMs: time, onsetMs, strength, levelDb: -26, floorDb: -60, flatness: 0.3 });

test('a short blow produces reversible particles while evidence is present', () => {
  const detector = new BlowDetector();
  assert.equal(detector.update(112, 0.8, audio(110), false), 'preview');
  assert.equal(detector.lastFeedbackMs, 12);
  assert.equal(detector.update(150, 0.8, audio(148), false), 'preview');
  assert.equal(detector.update(170, 0.8, audio(169, 0), false), 'idle');
  assert.equal(detector.previews, 1);
  assert.equal(detector.confirmations, 0);
});

test('sustained overlap confirms once and clears immediately when evidence stops', () => {
  const detector = new BlowDetector();
  for (const now of [110, 135, 160, 185]) {
    assert.equal(detector.update(now, 0.8, audio(now), false), 'preview');
  }
  assert.equal(detector.update(210, 0.8, audio(210), false), 'confirmed');
  assert.equal(detector.lastConfirmationMs, 110);
  assert.equal(detector.update(235, 0.8, audio(235), false), 'confirmed');
  assert.equal(detector.confirmations, 1);
  assert.equal(detector.update(245, 0.8, audio(244, 0), false), 'idle');
  assert.equal(detector.update(340, 0.8, audio(340, 0.8, 340), false), 'preview');
  assert.equal(detector.previews, 2);
});

test('mouth alone, sound alone and stale audio cannot trigger the combined test', () => {
  const detector = new BlowDetector();
  for (const now of [110, 140, 170, 200, 230, 260]) {
    assert.equal(detector.update(now, 0.75, audio(now, 0.08), false), 'idle');
    assert.equal(detector.update(now + 1, 0.19, audio(now), false), 'idle');
  }
  assert.equal(detector.update(340, 0.8, audio(260), false), 'idle');
  assert.equal(detector.previews, 0);
  assert.equal(detector.confirmations, 0);
});

test('gesture fallback is independent of the mic, with a longer hold and no claimed audio latency', () => {
  const detector = new BlowDetector();
  for (let now = 0; now < 550; now += 25) {
    assert.equal(detector.update(now, 0.72, null, true), 'preview');
  }
  assert.equal(detector.update(550, 0.72, null, true), 'confirmed');
  assert.equal(detector.lastFeedbackMs, null);
  assert.equal(detector.lastConfirmationMs, null);
  detector.reset();
  assert.equal(detector.update(600, 0.72, null, true), 'preview');
});
