import assert from 'node:assert/strict';
import test from 'node:test';
import { FISHEYE_PARAMETERS } from '../src/gifts/fisheye/config.ts';
import { CriticalSpring } from '../src/gifts/fisheye/critical-spring.ts';
import { HandPokes } from '../src/gifts/fisheye/hand-poke.ts';
import { baseSampleMap, cameraPointInGlass, projectOnBase } from '../src/gifts/fisheye/poke-projection.ts';
import { calculateStage } from '../src/shared/stage.ts';

const size = { width: 640, height: 480 };
const defaults = Object.fromEntries(FISHEYE_PARAMETERS.map(parameter => [parameter.id, parameter.default]));

// Synthetic 21-point hand with its tip at the requested raw camera position.
function hand(x, scale = 1, handedness = 'Left', pointing = true, openThumb = false) {
  const points = [
    [.05, .22, 0], [-.025, .178, 0], [-.05, .145, 0], [-.046, .115, 0], [-.01, .12, 0],
    [0, .145, 0], [0, .09, 0], [0, .045, 0], [0, 0, 0],
    [.043, .135, 0], [.043, .09, 0], [.043, .111, .016], [.041, .14, .027],
    [.079, .145, 0], [.079, .103, 0], [.079, .125, .014], [.077, .15, .023],
    [.112, .157, 0], [.112, .121, 0], [.112, .14, .012], [.109, .16, .021],
  ];
  if (!pointing) points[8] = [.04, .071, .018];
  if (openThumb) {
    points[3] = [-.085, .11, 0];
    points[4] = [-.12, .075, 0];
  }
  return { handedness, confidence: 1, landmarks: points.map(([dx, dy, z]) =>
    ({ x: x + dx * scale, y: .42 + dy * scale, z: z * scale })) };
}

test('dwell needs a new pointing observation and the hold follows without another trigger', () => {
  const pokes = new HandPokes(), options = { ...defaults, pokeByApproach: false };
  const update = (ms, hands) => pokes.update(hands, ms, size, options);
  assert.equal(update(0, [hand(.45)]).held.length, 0);
  assert.equal(update(149, [hand(.45)]).held.length, 0);
  assert.equal(update(149, [hand(.45, 2)]).held.length, 0);
  const first = update(150, [hand(.45)]).held[0];
  assert.ok(first);
  const moved = update(216, [hand(.52, 1.45)]);
  assert.ok(moved.held[0].point.x > first.point.x);
  assert.ok(moved.held[0].radius > first.radius && moved.held[0].strength > first.strength);
  const interrupted = update(250, [hand(.56, 1.45, 'Left', false)]);
  assert.deepEqual(interrupted.held, moved.held);
  assert.equal(update(340, [hand(.56, 1.45)]).held.length, 1);
  update(410, [hand(.56, 1.45, 'Left', false)]);
  assert.equal(update(540, [hand(.56, 1.45, 'Left', false)]).held.length, 1);
  assert.equal(update(620, [hand(.56, 1.45, 'Left', false)]).held.length, 1);
  const released = update(700, [hand(.56, 1.45, 'Left', false)]);
  assert.equal(released.held.length, 0);
  assert.deepEqual(released.released, [{slot: 0, time: 700}]);
  assert.deepEqual(update(700, []).released, []);
  assert.deepEqual(update(740, [hand(.56, 1.45, 'Left', false)]).released, []);
});

test('approach requires a pointing pose and palm-size changes do not release the lens', () => {
  const pokes = new HandPokes(), options = { ...defaults, pokeByDwell: false };
  const update = (ms, hands, overrides = {}) => pokes.update(hands, ms, size, { ...options, ...overrides });
  assert.equal(update(0, [hand(.45, 1, 'Left', true, true)]).held.length, 0);
  assert.equal(update(55, [hand(.45, 1.45, 'Left', true, true)]).held.length, 0);
  update(110, [hand(.45)]);
  assert.equal(update(160, [hand(.45, 1.35)], { pokeByApproach: false }).held.length, 0);
  assert.equal(update(200, [hand(.45, 1.7)]).held.length, 1);
  const near = update(310, [hand(.45, 1.7)]).held[0];
  update(360, [hand(.45, .9)]);
  const far = update(610, [hand(.45, .9)]).held[0];
  assert.ok(near.radius > far.radius && near.strength > far.strength);
  assert.equal(update(700, [hand(.45, .9, 'Left', true, true)]).held.length, 1);
  assert.equal(update(950, [hand(.45, .9, 'Left', true, true)]).held.length, 1);
});

test('two hands retain independent holds through reordered results and brief tracking loss', () => {
  const pokes = new HandPokes(), options = { ...defaults, pokeByApproach: false };
  const update = (ms, hands) => pokes.update(hands, ms, size, options);
  const left = hand(.35), right = hand(.65, 1, 'Right');
  update(0, [left, right]);
  const held = update(151, [right, left]);
  assert.deepEqual(held.held.map(poke => poke.point.x), [.35, .65]);
  assert.deepEqual(update(400, [right]).held.map(poke => poke.point.x), [.35, .65]);
  assert.deepEqual(update(450, [right, left]).held.map(poke => poke.point.x), [.35, .65]);
  assert.deepEqual(update(825, [right]).held.map(poke => poke.point.x), [.35, .65]);
  assert.deepEqual(update(1100, [right]).held.map(poke => poke.point.x), [.35, .65]);
  assert.deepEqual(update(1600, [right]).held.map(poke => poke.point.x), [.65]);
});

test('a hand missing beyond the tracking grace clears its press without a release wave', () => {
  const pokes = new HandPokes(), options = { ...defaults, pokeByApproach: false };
  const pointing = hand(.45);
  pokes.update([pointing], 0, size, options);
  assert.equal(pokes.update([pointing], 151, size, options).held.length, 1);
  const missing = pokes.update([], 151 + options.pokeLostMs, size, options);
  assert.deepEqual(missing, { held: [], released: [], pointing: 0 });
  assert.equal(pokes.update([pointing], 152 + options.pokeLostMs, size, options).held.length, 0);
});

test('fingertip projection inverts the base surface without flipping X', () => {
  const stage = calculateStage(size, { width: 360, height: 640 });
  const fit = .39, inner = .43, focus = { x: .11, y: -.07 };
  const map = baseSampleMap(focus, .36);
  const expected = { x: -.39, y: .29 };
  const mapped = map(expected);
  const { crop } = stage;
  const raw = {
    x: (crop.x + crop.width * (.5 + mapped.x * inner / fit)) / crop.sourceWidth,
    y: (crop.y + crop.height * (.5 + mapped.y * inner / fit * stage.width / stage.height)) / crop.sourceHeight,
  };
  const actual = projectOnBase(cameraPointInGlass(raw, stage, fit, inner), map);
  assert.ok(Math.hypot(actual.x - expected.x, actual.y - expected.y) < .001);
});

test('holding at a constant distance keeps the radius and strength constant', () => {
  const pokes = new HandPokes(), options = { ...defaults, pokeByApproach: false };
  const update = (ms, scale = 1) => pokes.update([hand(.45, scale)], ms, size, options);
  for (let ms = 0; ms < 150; ms += 30) update(ms);
  const initial = update(150).held[0];
  for (let ms = 180; ms <= 1200; ms += 30) assert.deepEqual(update(ms).held[0], initial);
  let previous = initial;
  for (let ms = 1230; ms <= 3300; ms += 30) {
    const current = update(ms, 1 + (ms - 1200) / 2100).held[0];
    assert.ok(current.radius >= previous.radius && current.strength >= previous.strength);
    previous = current;
  }
  assert.ok(previous.radius > initial.radius && previous.strength > initial.strength);
});

test('the critical spring approaches fixed and reversed targets without overshoot', () => {
  const spring = new CriticalSpring(0);
  let current = 0;
  for (let i = 0; i < 40; i++) {
    const next = spring.update(1, 16, 120);
    assert.ok(next >= current && next <= 1);
    current = next;
  }
  for (let i = 0; i < 40; i++) {
    const next = spring.update(.3, 16, 120);
    assert.ok(next <= current && next >= .3);
    current = next;
  }
});
test('a stationary tip survives faulty joint depth and interrupted bend observations', () => {
  const pokes = new HandPokes(), options = { ...defaults, pokeByApproach: false };
  const update = (ms, hands) => pokes.update(hands, ms, size, options);
  const steady = hand(.45);
  update(0, [steady]);
  assert.equal(update(150, [steady]).held.length, 1);

  const noisy = hand(.45);
  noisy.landmarks[7].z = .2;
  for (let ms = 180; ms <= 1080; ms += 30) {
    assert.equal(update(ms, [noisy]).held.length, 1);
  }
  assert.equal(update(1110, [steady]).held.length, 1);

  const curled = hand(.45, 1, 'Left', false);
  assert.equal(update(1150, [curled]).held.length, 1);
  assert.equal(update(1600, []).held.length, 1);
  assert.equal(update(1810, [curled]).held.length, 1);
  assert.equal(update(1950, [steady]).held.length, 1);
});
