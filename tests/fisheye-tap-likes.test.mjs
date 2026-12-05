import assert from 'node:assert/strict';
import test from 'node:test';
import { TapLikes } from '../src/gifts/tap-likes.ts';

test('the first double tap gives one like, and each later tap gives one until the run resets', () => {
  const taps = new TapLikes();
  assert.equal(taps.tap({x:10,y:20}, 100), false);
  assert.equal(taps.tap({x:12,y:20}, 210), true);
  assert.equal(taps.tap({x:130,y:200}, 230), true);
  assert.equal(taps.tap({x:130,y:190}, 6000), true);
  taps.reset();
  assert.equal(taps.tap({x:130,y:190}, 6100), false);
});

test('slow or far-apart taps cannot enable consecutive likes', () => {
  const taps = new TapLikes();
  assert.equal(taps.tap({x:20,y:20}, 0), false);
  assert.equal(taps.tap({x:20,y:20}, 500), false);
  assert.equal(taps.tap({x:150,y:20}, 540), false);
  assert.equal(taps.tap({x:147,y:20}, 600), true);
});
