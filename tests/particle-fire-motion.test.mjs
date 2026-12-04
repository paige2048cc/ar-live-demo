import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlumeMotion } from '../src/gifts/particle-fire/motion.ts';
import { PlumeAtlas } from '../src/gifts/particle-fire/plume.ts';

test('flame roots attach immediately while upper bands retain the old position', () => {
  const motion = new PlumeMotion();
  for (let time = 0; time <= 220; time += 20) {
    motion.update({ x: 100 + time * 0.25, y: 120 }, time, 140);
  }
  assert.deepEqual(motion.offset(0), { x: 0, y: 0 });
  assert.equal(motion.offset(1).x, -55);
  assert.ok(motion.offset(0.5).x < 0 && motion.offset(0.5).x > -55);
  for (let time = 240; time <= 460; time += 20) motion.update({ x: 155, y: 120 }, time, 140);
  assert.deepEqual(motion.offset(1), { x: 0, y: 0 });
});

test('a missing track or viewport jump does not drag the flame across the frame', () => {
  const motion = new PlumeMotion();
  motion.update({ x: 110, y: 120 }, 10, 140);
  motion.update({ x: 320, y: 100 }, 20, 140);
  assert.deepEqual(motion.offset(1), { x: 0, y: 0 });
  motion.update({ x: 270, y: 280 }, 520, 140);
  assert.deepEqual(motion.offset(1), { x: 0, y: 0 });
});

test('visible fire characters keep rising as the bright core changes', (t) => {
  const ctx = {
    createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
    putImageData() {}, clearRect() {}, drawImage() {}, save() {}, restore() {},
    translate() {}, rotate() {}, transform() {}, fillRect() {},
  };
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { delete globalThis.document; });
  const atlas = new PlumeAtlas();
  const motion = new PlumeMotion();
  let positions = new Map();
  const glyphs = { draw: (_, id, _x, y) => { if (ctx.globalAlpha >= 0.12) positions.set(id, y); } };
  let comparisons = 0;
  for (let frame = 0; frame <= 120; frame++) {
    const previous = positions;
    positions = new Map();
    atlas.draw(ctx, frame / 60, 0, 0, 300, 300, 0, 1, motion, 0, glyphs);
    for (const [id, y] of positions) {
      if (!previous.has(id)) continue;
      assert.ok(y < previous.get(id), `Character ${id} moved downward on frame ${frame}`);
      comparisons++;
    }
  }
  assert.ok(comparisons > 100);
});

test('the fingertip wake displaces upper bands more than lower bands during a swipe', () => {
  const motion = new PlumeMotion(145);
  for (let time = 0; time <= 160; time += 20) {
    motion.update({ x: 60 + time * 0.24, y: 75 - time * 0.1 }, time, 90);
  }
  assert.deepEqual(motion.offset(0), { x: 0, y: 0 });
  for (const axis of ['x', 'y']) {
    const low = Math.abs(motion.offset(0.2)[axis]);
    const middle = Math.abs(motion.offset(0.55)[axis]);
    const top = Math.abs(motion.offset(1)[axis]);
    assert.ok(low > 0 && low < middle && middle < top);
  }
  for (let time = 180; time <= 340; time += 20) {
    motion.update({ x: 98.4, y: 59 }, time, 90);
  }
  assert.ok(Math.hypot(motion.offset(1).x, motion.offset(1).y) < 0.01);
});
