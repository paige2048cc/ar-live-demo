import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PlumeMotion } from '../src/gifts/particle-fire/motion.ts';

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
