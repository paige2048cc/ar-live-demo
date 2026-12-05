import assert from 'node:assert/strict';
import test from 'node:test';
import { CriticalSpring } from '../src/gifts/fisheye/critical-spring.ts';
import { likeBoostTarget } from '../src/gifts/fisheye/like-boost.ts';

test('early likes are visible and later likes converge to a ceiling without retriggering', () => {
  const cap = 14;
  assert.equal(likeBoostTarget(0, cap), 0);
  assert.ok(likeBoostTarget(1, cap) > .15);
  for (let i = 1; i <= cap; i++) assert.ok(likeBoostTarget(i, cap) > likeBoostTarget(i - 1, cap));
  assert.equal(likeBoostTarget(14, cap), 1);
  assert.equal(likeBoostTarget(100, cap), 1);
  const spring = new CriticalSpring(0);
  let previous = 0;
  for (let i = 0; i < 80; i++) {
    const current = spring.update(1, 16, 260);
    assert.ok(current > previous && current < 1);
    previous = current;
  }
  assert.ok(previous > .95);
});

test('the highest allowed boost keeps the base mirror mapping locally oriented across the disk', async () => {
  const { FISHEYE_PARAMETERS, SURFACE } = await import('../src/gifts/fisheye/config.ts');
  const { glassSample } = await import('../src/gifts/fisheye/surface.ts');
  const maximum = FISHEYE_PARAMETERS.find(({id}) => id === 'likePeakStrength').max;
  const slope = SURFACE.maxBaseSlope * maximum / (1 + maximum);
  const map = (x, y) => glassSample({x, y}, {x: .45, y: 0}, slope, [], [], 1, 1);
  const step = .001;
  for (let i = -10; i <= 10; i++) for (let j = -10; j <= 10; j++) {
    const x = i / 10, y = j / 10;
    if (Math.hypot(x, y) >= 1) continue;
    const a = map(x - step, y), b = map(x + step, y);
    const c = map(x, y - step), d = map(x, y + step);
    const determinant = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
    assert.ok(determinant > 0);
  }
});
