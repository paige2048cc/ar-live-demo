import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateStage } from '../src/shared/stage.ts';
import { FACE_EXPRESSION_WARP, FISHEYE_PARAMETERS, SURFACE } from '../src/gifts/fisheye/config.ts';
import { FisheyeExpressions } from '../src/gifts/fisheye/expressions.ts';

const options = Object.fromEntries(FISHEYE_PARAMETERS.map(parameter => [parameter.id, parameter.default]));
const stage = calculateStage({ width: 640, height: 480 }, { width: 360, height: 640 });
const face = [];
for (const index of FACE_EXPRESSION_WARP.mouth) face[index] = { x: 0.53, y: 0.62 };
for (const index of FACE_EXPRESSION_WARP.leftEye) face[index] = { x: 0.57, y: 0.44 };
for (const index of FACE_EXPRESSION_WARP.rightEye) face[index] = { x: 0.44, y: 0.43 };
for (const [index, x, y] of [[234, .4, .5], [454, .6, .5], [10, .5, .31], [152, .5, .72]]) face[index] = { x, y };

function update(warp, relative, deltaMs = 1000, calibrated = true, faceLandmarks = [face]) {
  return warp.update({ faceLandmarks, expressions: { relative, calibrated } }, stage, 0.4, 0.43, deltaMs, options);
}

test('calibrated relative coefficients drive the correct anatomical regions and signs', () => {
  const warp = new FisheyeExpressions();
  const scores = { jawOpen: 0.5, eyeWideLeft: 0.8, browInnerUp: 0.3, mouthPucker: 0.4,
    browDownLeft: 0.5, browDownRight: 0.5, mouthSmileLeft: 0.8, mouthSmileRight: 0.85 };
  const neutral = update(warp, scores, 1000, false);
  assert.ok(Object.values(neutral.diagnostics).every(value => value === 0));
  const active = update(warp, scores);
  assert.ok(Math.abs(active.jaw[3] - 0.5 * options.jawBulge * SURFACE.expressionGain) < 0.001);
  assert.ok(active.leftEye[0] > 0 && active.rightEye[0] < 0);
  assert.ok(active.leftEye[3] > active.rightEye[3] && active.rightEye[3] > 0);
  assert.ok(active.pucker[3] > 0 && active.angry[3] < 0);
  assert.ok(active.jaw[1] > active.leftEye[1]);
});

test('expression springs begin gradually, overshoot, and release when the face is lost', () => {
  const warp = new FisheyeExpressions();
  const scores = { jawOpen: 0.8 };
  const target = scores.jawOpen * options.jawBulge * SURFACE.expressionGain;
  const first = update(warp, scores, 1000 / 60);
  assert.ok(first.jaw[3] > 0 && first.jaw[3] < target / 2);
  const values = Array.from({ length: 50 }, () => update(warp, scores, 1000 / 60).jaw[3]);
  assert.ok(Math.max(...values) > target);
  assert.ok(Math.abs(values.at(-1) - target) < 0.001);
  const released = update(warp, scores, 1000 / 60, true, []);
  assert.ok(released.jaw[3] > 0 && released.jaw[3] < target);
  assert.equal(update(warp, scores, 1500, true, []).jaw[3], 0);
});

test('a sustained smile score does not drive any mirror deformation by itself', () => {
  const warp = new FisheyeExpressions();
  const scores = { mouthSmileLeft: 1, mouthSmileRight: 1 };
  for (let i = 0; i < 60; i++) {
    const smiling = update(warp, scores, 1000 / 60);
    assert.ok(Object.values(smiling.diagnostics).every(value => value === 0));
  }
});
