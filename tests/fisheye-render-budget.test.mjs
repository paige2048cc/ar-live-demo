import assert from 'node:assert/strict';
import test from 'node:test';
import { RenderBudget } from '../src/gifts/fisheye/render-budget.ts';

function windowAt(budget, delta, count) {
  for (let i = 0; i < count; i++) budget.observe(delta, true);
}

test('only sustained low FPS reduces quality and the next gift starts at full quality', () => {
  const budget = new RenderBudget();
  windowAt(budget, 40, 25);
  assert.equal(budget.fps, 25);
  assert.equal(budget.reduced, false);
  windowAt(budget, 16, 63);
  assert.equal(budget.fps, 62.5);
  windowAt(budget, 40, 49);
  assert.equal(budget.reduced, false);
  budget.observe(40, true);
  assert.equal(budget.reduced, true);
  windowAt(budget, 16, 126);
  assert.equal(budget.reduced, true);
  assert.equal(new RenderBudget().reduced, false);
});

test('visibility changes and long gaps break a streak of slow frames', () => {
  const budget = new RenderBudget();
  for (const [delta, visible] of [[40, false], [500, true]]) {
    windowAt(budget, 40, 25);
    budget.observe(delta, visible);
    assert.equal(budget.fps, null);
    assert.equal(budget.reduced, false);
  }
  windowAt(budget, 40, 25);
  assert.equal(budget.reduced, false);
});
