import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BreathInteraction } from '../src/gifts/particle-fire/breath-interaction.ts';

const mouth = { position: { x: 180, y: 210 }, score: 0.82, scale: 110 };
const makeFlame = (x = 234, y = 225) => ({ anchor: { x, y }, heat: 1, lastSeenAt: 0 });
const audio = (now, strength) => ({
  mode: 'audio',
  audio: { timestampMs: now, onsetMs: 0, strength, levelDb: -28, floorDb: -60, flatness: 0.28 },
});
function sample(detector, now, flames, input, measuredMouth = mouth, extinguish = () => {}) {
  for (const flame of flames) flame.lastSeenAt = now;
  return detector.update(now, now, 0.02, measuredMouth, input, flames, extinguish);
}

test('a short blow bends only the near flame on the first eligible frame', () => {
  const detector = new BreathInteraction();
  const near = makeFlame(), far = makeFlame(320, 240);
  const first = sample(detector, 20, [near, far], audio(20, 0.53));
  assert.equal(first.flame, near);
  assert.ok(first.direction.x > 0.9 && first.strength >= 0.6);
  assert.equal(detector.phase, 'preview');
  sample(detector, 40, [near, far], audio(40, 0.65));
  const after = sample(detector, 60, [near, far], audio(60, 0));
  assert.ok(after.strength < first.strength);
  assert.equal(near.heat, 1);
  assert.equal(far.heat, 1);
});

test('sustained blowing shrinks a fingertip flame, then extinguishes once and holds the same target', () => {
  const detector = new BreathInteraction();
  const near = makeFlame(), other = makeFlame(111, 230);
  const flames = [near, other], burnedOut = [];
  const extinguish = flame => { burnedOut.push(flame); flames.splice(flames.indexOf(flame), 1); };
  for (let now = 0; now <= 400; now += 20) sample(detector, now, flames, audio(now, 0.9), mouth, extinguish);
  assert.ok(near.heat > 0 && near.heat < 0.8);
  assert.equal(other.heat, 1);
  for (let now = 420; now <= 1200; now += 20) sample(detector, now, flames, audio(now, 0.9), mouth, extinguish);
  assert.deepEqual(burnedOut, [near]);
  assert.equal(detector.extinguished, 1);
  assert.equal(other.heat, 1);
  for (let now = 1220; now <= 1360; now += 20) sample(detector, now, flames, audio(now, 0), mouth, extinguish);
  assert.equal(sample(detector, 1380, flames, audio(1380, 0.8)).flame, other);
});

test('voiced rounded syllables, unrounded sibilants and distant hands leave the flame unchanged', () => {
  const detector = new BreathInteraction();
  const near = makeFlame(), far = makeFlame(390, 390);
  for (let now = 0; now < 900; now += 20) {
    const sound = now % 80 < 40 ? 0.12 : 0.84;
    const score = sound < 0.2 ? 0.80 : 0.20;
    assert.equal(sample(detector, now, [near], audio(now, sound), { ...mouth, score }), null);
  }
  for (let now = 900; now <= 1200; now += 20) {
    assert.equal(sample(detector, now, [far], audio(now, 0.84)), null);
  }
  assert.equal(detector.detector.previews, 0);
  assert.equal(near.heat, 1);
  assert.equal(far.heat, 1);
});

test('a partial blow recovers when it stops and gesture fallback needs a sustained hold', () => {
  const detector = new BreathInteraction();
  const flame = makeFlame();
  for (let now = 0; now <= 280; now += 20) sample(detector, now, [flame], audio(now, 0.8));
  assert.ok(flame.heat < 1);
  for (let now = 300; now <= 1150; now += 20) sample(detector, now, [flame], audio(now, 0));
  assert.equal(flame.heat, 1);
  const gesture = { mode: 'gesture', audio: null };
  for (let now = 1160; now < 1710; now += 20) assert.equal(sample(detector, now, [flame], gesture), null);
  assert.ok(sample(detector, 1720, [flame], gesture));
});
