import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateStage } from '../src/shared/stage.ts';
import { FISHEYE_PARAMETERS, SURFACE } from '../src/gifts/fisheye/config.ts';
import { boundedCameraUv, cameraFit, glassSample, interiorSamples, locateSample, magnificationAt, pressBuckling, pressDepth, pressFootprintRadius, pressMeanCurvature, pressSurface } from '../src/gifts/fisheye/surface.ts';

const focus = { x: 0, y: 0 };
const fit = .46;
const map = (expressions = [], presses = []) => point => glassSample(point, focus, .33, expressions, presses, fit, 1);
const press = (x, y, radius, strength) => {
  const center = { x, y }, depth = pressDepth(strength, center);
  return { lobe: [x, y, radius, depth], axis: {x: 0, y: 1}, buckling: pressBuckling(depth, center) };
};

test('the clamped height field fixes both height and slope at the rim', () => {
  const centered = press(0, 0, .24, .7);
  const byRim = press(.85, 0, .24, .7);
  assert.ok(Math.abs(pressSurface({x:.85,y:0}, byRim).height) < Math.abs(pressSurface(focus, centered).height));
  const inward = pressSurface({x:.73,y:0}, byRim);
  const outward = pressSurface({x:.97,y:0}, byRim);
  assert.ok(inward.height < outward.height && Math.abs(outward.height) > 0);
  for (const x of [1, 1.01]) assert.deepEqual(pressSurface({x,y:0}, byRim), { height: 0, gradient: { x: 0, y: 0 } });
});

test('near indentation reaches farther out while the rim remains clamped', () => {
  const radius = .34;
  const far = pressFootprintRadius(radius, 0);
  const middle = pressFootprintRadius(radius, .5);
  const near = pressFootprintRadius(radius, 1);
  assert.equal(far, radius);
  assert.ok(far < middle && middle < near);
  assert.equal(near, radius * Math.sqrt(SURFACE.nearPressDepthMultiplier));

  const beyondFar = { x: 0, y: .65 };
  assert.equal(pressSurface(beyondFar, press(0, 0, far, .7)).height, 0);
  assert.ok(pressSurface(beyondFar, press(0, 0, near, .7)).height < 0);
  assert.deepEqual(pressSurface({ x: 1, y: 0 }, press(.85, 0, near, .7)),
    { height: 0, gradient: { x: 0, y: 0 } });
});

test('the analytic gradient matches numerical derivatives at a noncentral press', () => {
  const contact = press(.77, -.09, .3, 1.18);
  assert.ok(contact.buckling > 0);
  const p = {x: .79, y: -.14};
  const estimate = axis => {
    const h = 1e-5;
    const at = delta => pressSurface({...p, [axis]: p[axis] + delta}, contact).height;
    return (at(h) - at(-h)) / (2 * h);
  };
  const actual = pressSurface(p, contact).gradient;
  assert.ok(Math.abs(actual.x - estimate('x')) < 1e-8);
  assert.ok(Math.abs(actual.y - estimate('y')) < 1e-8);
});

test('the default contact crosses from convex through flat to concave as the hand approaches', () => {
  const options = Object.fromEntries(FISHEYE_PARAMETERS.map(({id, default: value}) => [id, value]));
  const light = options.pokeMagnification, deep = light + options.pokeMagnificationGrowth;
  const flat = SURFACE.shellCurvature / ((1 + SURFACE.crossFingerMetric) / 2);
  const crossing = flat * SURFACE.pressDepthKnee / (SURFACE.pressDepthGain - flat);
  assert.ok(light < crossing && crossing < deep);
  assert.ok(pressMeanCurvature(focus, [press(0, 0, .24, light)]) < 0);
  assert.ok(Math.abs(pressMeanCurvature(focus, [press(0, 0, .24, crossing)])) < .001);
  assert.ok(pressMeanCurvature(focus, [press(0, 0, .24, deep)]) > 0);
});

test('face bulges and finger depressions both contribute to the reflected sample', () => {
  const at = { x: .06, y: .08 };
  const jaw = [0, .04, .22, .18], first = press(.08, .05, .24, .65);
  const ordinary = map()(at);
  const expression = map([jaw])(at);
  const pressed = map([], [first])(at);
  const combined = map([jaw], [first])(at);
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  assert.ok(distance(ordinary, pressed) > .0005);
  assert.ok(distance(expression, combined) > .0005);
  assert.ok(distance(pressed, combined) > .0005);

  const target = { x: .035, y: .24 };
  const center = locateSample(map(), target, target);
  assert.ok(center);
  const centeredJaw = [center.x, center.y, .14, .3];
  const centeredPress = press(center.x, center.y, .28, .44);
  const firstMag = magnificationAt(map([centeredJaw]), center, fit);
  const combinedMag = magnificationAt(map([centeredJaw], [centeredPress]), center, fit);
  assert.ok(firstMag && combinedMag > firstMag);
});

test('regional samples cover a polygon interior and omit the bounding-box corners', () => {
  const samples = interiorSamples([{x:0,y:1},{x:1,y:0},{x:2,y:1},{x:1,y:2}]);
  assert.ok(samples.length > 1 && samples.length < 25);
  assert.ok(samples.every(({x,y}) => Math.abs(x-1) + Math.abs(y-1) <= 1));
});


test('higher load increases depth and buckling while the rim raises the effective threshold', () => {
  const light = press(0, 0, .3, .50), near = press(0, 0, .3, .86), hard = press(0, 0, .3, 1.26);
  const edge = press(.9, 0, .3, .86);
  assert.equal(light.buckling, 0);
  assert.ok(near.buckling > 0 && hard.buckling > near.buckling);
  assert.ok(edge.buckling < near.buckling);
  const elasticNear = SURFACE.pressDepthGain * .86 / (SURFACE.pressDepthKnee + .86);
  assert.ok(near.lobe[3] > elasticNear);
  assert.ok(pressSurface(focus, hard).height < pressSurface(focus, near).height);
});

test('buckling breaks symmetry continuously and is anchored to the contact orientation', () => {
  const pressure = press(0, 0, .42, .99);
  const plain = { ...pressure, buckling: 0 };
  const a = { x: 0, y: .32 }, b = { x: 0, y: -.32 };
  assert.equal(pressSurface(a, plain).height, pressSurface(b, plain).height);
  assert.ok(Math.abs(pressSurface(a, pressure).height - pressSurface(b, pressure).height) > .12 * Math.abs(pressSurface(a, plain).height));
  const rotated = { ...pressure, axis: { x: 1, y: 0 } };
  assert.equal(pressSurface(a, pressure).height, pressSurface({x: .32, y: 0}, rotated).height);
  const threshold = SURFACE.shellCurvature * SURFACE.bucklingCurvatureRatio * 2 / (1 + SURFACE.crossFingerMetric);
  assert.ok(pressBuckling(threshold - 1e-5, focus) < 1e-8);
  assert.ok(pressBuckling(threshold + 1e-5, focus) < 1e-7);
});

test('the near-distance ramp doubles the height-field ceiling without changing the far press', () => {
  const center = { x: .2, y: -.1 };
  const baseline = pressDepth(.86, center);
  assert.equal(pressDepth(.86, center, 0), baseline);
  assert.equal(pressDepth(.86, center, 1), 2 * baseline);
  let previous = baseline;
  for (let step = 1; step <= 20; step++) {
    const current = pressDepth(.86, center, step / 20);
    assert.ok(current > previous && current <= 2 * baseline);
    previous = current;
  }
});

test('camera edge sampling compresses continuously and preserves left-to-right order', () => {
  for (const strength of [.2, 1, 1.08]) {
    let previous = -1;
    for (let i = -100; i <= 200; i++) {
      const uv = boundedCameraUv(i / 100, strength);
      assert.ok(uv > 0 && uv < 1 && uv > previous);
      previous = uv;
    }
  }
  assert.equal(boundedCameraUv(.2, 1), .2);
  assert.equal(boundedCameraUv(.8, 0), .8);
});

test('framing reserves camera pixels at the rim across mobile and desktop crop ratios', () => {
  for (const source of [{width:1280,height:720}, {width:720,height:1280}]) {
    for (const viewport of [{width:390,height:844}, {width:640,height:640}, {width:844,height:390}]) {
      const {crop} = calculateStage(source, viewport);
      const shortest = Math.min(viewport.width, viewport.height);
      const aspect = {x:viewport.width / shortest, y:viewport.height / shortest};
      const inner = .44;
      const scale = cameraFit(inner, aspect, crop, .05);
      const xSpan = inner * crop.width / (scale * aspect.x * crop.sourceWidth);
      const ySpan = inner * crop.height / (scale * aspect.y * crop.sourceHeight);
      assert.ok(Math.max(xSpan, ySpan) <= SURFACE.textureRimLimit + 1e-12);
      for (const span of [xSpan, ySpan]) {
        const at = r => boundedCameraUv(.5 + span * r, 1);
        assert.ok((at(1) - at(.99)) / (.01 * span) > .6);
      }
    }
  }
});
