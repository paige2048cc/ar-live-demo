import assert from 'node:assert/strict';
import test from 'node:test';
import { FISHEYE_PARAMETERS, HEIGHT_FIELD } from '../src/gifts/fisheye/config.ts';
import { MirrorHeightField } from '../src/gifts/fisheye/height-field.ts';

const defaults = Object.fromEntries(FISHEYE_PARAMETERS.map(parameter => [parameter.id, parameter.default]));
const { resolution, stepMs } = HEIGHT_FIELD;
const center = 32 * resolution + 32;
const adjacent = center + 6;

test('a localized press launches a wave and the mirror settles flat', () => {
  const field = new MirrorHeightField();
  assert.equal(field.advance(stepMs, defaults), null);
  field.press({ x: 0, y: 0 }, 0.15, 0.4);
  const initial = field.advance(0, defaults);
  assert.ok(initial[center] < -0.35);
  assert.equal(initial[adjacent], 0);

  let propagated = false;
  let rebounded = false;
  let updates = 0;
  for (let i = 0; i < 1500; i++) {
    const heights = field.advance(stepMs, defaults);
    if (heights === null) break;
    updates++;
    propagated ||= Math.abs(heights[adjacent]) > 0.001;
    rebounded ||= heights[center] > 0.001;
    assert.equal(heights[0], 0);
    assert.equal(heights[resolution * 32], 0);
  }
  assert.ok(propagated && rebounded);
  assert.ok(updates < 1500);
  assert.equal(field.active, false);
  assert.equal(initial[center], 0);
});

test('fixed steps give the same surface across frame splits at maximum stiffness', () => {
  const hardest = {
    waveSpeed: FISHEYE_PARAMETERS.find(({ id }) => id === 'waveSpeed').max,
    waveDamping: FISHEYE_PARAMETERS.find(({ id }) => id === 'waveDamping').min,
    waveRestoring: FISHEYE_PARAMETERS.find(({ id }) => id === 'waveRestoring').max,
  };
  const a = new MirrorHeightField(), b = new MirrorHeightField();
  for (const field of [a, b]) {
    field.press({ x: -0.6, y: 0.4 }, 0.21, 0.65);
    field.press({ x: 0.5, y: -0.45 }, 0.18, 0.65);
  }
  for (let i = 0; i < 120; i++) {
    const batch = a.advance(2 * stepMs, hardest);
    b.advance(stepMs, hardest);
    const split = b.advance(stepMs, hardest);
    assert.deepEqual(batch, split);
    assert.ok(batch.every(height => Number.isFinite(height) && Math.abs(height) < 2));
  }
});
