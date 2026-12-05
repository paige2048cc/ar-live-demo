import assert from 'node:assert/strict';
import test from 'node:test';
import { FISHEYE_PARAMETERS } from '../src/gifts/fisheye/config.ts';
import { glassSample, interiorSamples, locateSample, magnificationAt, pressGradient, sampleMagnification } from '../src/gifts/fisheye/surface.ts';

const focus = { x: 0.01, y: -.05 };
const fit = .46;
const map = (expressions = [], presses = []) => point => glassSample(point, focus, .33, expressions, presses, fit, 1);

test('the renderer adds each gradient without weighting or substituting another layer', () => {
  const at = { x: .06, y: .26 };
  const jaw = [0, .23, .16, .44], first = [.08, .23, .13, .75], second = [-.08, .24, .17, .8];
  const original = map()(at), expression = map([jaw])(at);
  const press1 = map([], [first])(at), press2 = map([], [second])(at);
  const combined = map([jaw], [first, second])(at);
  for (const axis of ['x', 'y']) {
    assert.ok(Math.abs(combined[axis] - (expression[axis] + press1[axis] + press2[axis] - 2 * original[axis])) < 1e-12);
  }
});

test('the press center converges and adds to a mouth bulge at the same center', () => {
  const target = { x: .035, y: .24 };
  const center = locateSample(map(), target, target);
  assert.ok(center);
  const jaw = [center.x, center.y, .14, .3];
  const press = [center.x, center.y, .28, .44];
  assert.ok(pressGradient({ x: center.x + .005, y: center.y }, press).x < 0);
  const first = sampleMagnification(map([jaw]), target, center, fit);
  const combined = sampleMagnification(map([jaw], [press]), target, center, fit);
  assert.ok(first && combined > first);
});

test('regional samples cover a polygon interior and omit the bounding-box corners', () => {
  const samples = interiorSamples([{x:0,y:1},{x:1,y:0},{x:2,y:1},{x:1,y:2}]);
  assert.ok(samples.length > 1 && samples.length < 25);
  assert.ok(samples.every(({x,y}) => Math.abs(x-1) + Math.abs(y-1) <= 1));
});


test('the default press gain grows monotonically from approximately 1.5× to 3× in the centered model', () => {
  const options = Object.fromEntries(FISHEYE_PARAMETERS.map(({id, default: value}) => [id, value]));
  const origin = { x: 0, y: 0 };
  const model = presses => point => glassSample(point, origin, .33, [], presses, fit, 1);
  const neutral = magnificationAt(model([]), origin, fit);
  let first, previous = 1;
  for (let i = 0; i <= 10; i++) {
    const radius = options.pokeRadius + options.pokeRadiusGrowth * i / 10;
    const strength = options.pokeMagnification + options.pokeMagnificationGrowth * i / 10;
    const press = [0, -radius * options.pokeCenterOffset, radius, strength];
    const current = magnificationAt(model([press]), origin, fit) / neutral;
    first ??= current;
    assert.ok(current > previous);
    previous = current;
  }
  assert.ok(Math.abs(first - 1.5) < .2);
  assert.ok(Math.abs(previous - 3) < .55);
});


test('the press pulls the surrounding image inward past the old cutoff and responds to maximum settings', () => {
  const radius = .44;
  const shoulder = { x: .34, y: 0 };
  const ordinary = pressGradient(shoulder, [0, 0, radius, .92]);
  const maximum = pressGradient(shoulder, [0, 0, radius, 1.26]);
  assert.ok(ordinary.x < -.1);
  assert.ok(maximum.x < ordinary.x);
});
