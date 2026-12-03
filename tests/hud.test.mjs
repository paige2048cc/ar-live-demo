import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateCrop } from '../src/crop.ts';
import { FrameRateWindow, DebugHud } from '../src/hud.ts';

test('FPS is the last-second processed-frame rate, not an average of instantaneous reciprocals', () => {
  const fps = new FrameRateWindow();
  assert.equal(fps.sample(0), null);
  for (let index = 1; index <= 30; index++) {
    assert.ok(Math.abs(fps.sample(index * 1000 / 30) - 30) < 1e-8);
  }
  fps.reset();
  for (const timestamp of [0, 100, 200]) fps.sample(timestamp);
  assert.equal(fps.sample(1000), 3);
  assert.equal(fps.sample(1000), 3, 'duplicate timestamps are not counted twice');
  assert.equal(fps.sample(2000), 1, 'old frames leave the trailing one-second window');
  fps.reset();
  assert.equal(fps.sample(5000), null, 'background gaps do not contaminate a resumed window');
  assert.equal(fps.sample(5050), 20);
});

test('diagnostics stay accurate while hidden and report both models, resolution, crop and handedness', () => {
  const elements = new Map();
  const container = { innerHTML: '', querySelector(selector) {
    if (!elements.has(selector)) elements.set(selector, { textContent: '', value: 0, addEventListener() {} });
    return elements.get(selector);
  } };
  globalThis.window = {innerWidth: 393, innerHeight: 852};
  const hud = new DebugHud(container);
  const crop = calculateCrop(1280, 720, 9 / 16);
  const frame = { stage: {width: 393, height: 852, crop}, timestampMs: 0, sourceSize: { width: 1280, height: 720 }, faceCount: 1, hasFace: true,
    faceBlendshapes: [{ jawOpen: 0.8, mouthSmileLeft: 0.2, mouthSmileRight: 0.6 }],
    handCount: 2, hands: [{ handedness: 'Left', confidence: 0.98 }, { handedness: 'Right', confidence: 0.97 }],
    timings: { faceMs: 7.25, handMs: 12.5 }, delegates: { face: 'GPU', hand: 'CPU' } };
  hud.update(frame, crop);
  for (let index = 1; index <= 30; index++) hud.update({ ...frame, timestampMs: index * 1000 / 30 }, crop, false);
  hud.update({ ...frame, timestampMs: 1000 }, crop);
  const stat = name => elements.get(`[data-stat="${name}"]`).textContent;
  assert.equal(stat('fps'), '30.0'); assert.equal(stat('faceTime'), '7.3 ms'); assert.equal(stat('handTime'), '12.5 ms');
  assert.equal(stat('viewport'), '393 × 852'); assert.equal(stat('stage'), '393 × 852'); assert.equal(stat('cropOrigin'), 'x 437.5 · y 0');
  assert.equal(stat('camera'), '1280 × 720'); assert.equal(stat('crop'), '405 × 720');
  assert.equal(stat('delegate'), 'Face GPU · Hand CPU');
  assert.equal(stat('handedness'), 'Left (0.98) · Right (0.97)');
  assert.equal(elements.get('[data-expression="mouthSmile"]').textContent, '0.400');
  hud.update({ ...frame, timestampMs: 1001, hasFace: false, faceCount: 0, faceBlendshapes: [], hands: [], handCount: 0 }, crop);
  assert.equal(stat('faceCount'), '0'); assert.equal(stat('handCount'), '0'); assert.equal(stat('handedness'), 'None');
  assert.equal(elements.get('[data-expression="jawOpen"]').textContent, '—');
  hud.update({...frame, stage: {width: 852, height: 393}, timestampMs: 1001}, calculateCrop(1280, 720, 852 / 393));
  assert.equal(stat('stage'), '852 × 393', 'resize updates geometry even for a cached timestamp');
  hud.pause(); assert.equal(stat('fps'), '—');
  hud.update({ ...frame, timestampMs: 5000 }, crop); assert.equal(stat('fps'), '—');
  hud.reset(); assert.equal(stat('delegate'), '—'); assert.equal(stat('handedness'), '—');
});
