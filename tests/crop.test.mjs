import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateCrop, normalizedToCropPixel } from '../src/crop.ts';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);

test('landscape, portrait, square and extra-tall sources use the largest centered 9:16 crop', () => {
  for (const [width, height] of [[1280, 720], [720, 1280], [480, 640], [640, 480], [1000, 1000], [400, 1200]]) {
    const crop = calculateCrop(width, height, 9 / 16);
    near(crop.width / crop.height, 9 / 16);
    near(crop.x * 2 + crop.width, width);
    near(crop.y * 2 + crop.height, height);
    assert.ok(crop.x >= 0 && crop.y >= 0);
    assert.ok(crop.width === width || crop.height === height);
    const center = normalizedToCropPixel({ x: 0.5, y: 0.5 }, crop, { width: 540, height: 960 });
    near(center.x, 270); near(center.y, 480);
  }
});

test('cropped-out landmarks are omitted without changing source coordinates or mirroring x', () => {
  const crop = calculateCrop(1280, 720, 9 / 16);
  const output = { width: 540, height: 960 };
  const outside = Object.freeze({ x: 0.1, y: 0.5, z: -0.2 });
  assert.equal(normalizedToCropPixel(outside, crop, output), null);
  assert.deepEqual(outside, { x: 0.1, y: 0.5, z: -0.2 });
  const left = normalizedToCropPixel({ x: 0.4, y: 0.5 }, crop, output);
  const right = normalizedToCropPixel({ x: 0.6, y: 0.5 }, crop, output);
  assert.ok(left.x < 270 && right.x > 270);
  assert.equal(normalizedToCropPixel({ x: 0.5, y: -0.01 }, crop, output), null);
  const tall = calculateCrop(400, 1200, 9 / 16);
  assert.equal(normalizedToCropPixel({ x: 0.5, y: 0.05 }, tall, output), null);
});

test('crop boundaries map to output boundaries; incomplete video dimensions are rejected', () => {
  const crop = calculateCrop(1280, 720, 9 / 16);
  const output = { width: 540, height: 960 };
  const left = normalizedToCropPixel({ x: crop.x / 1280, y: 0 }, crop, output);
  const right = normalizedToCropPixel({ x: (crop.x + crop.width) / 1280, y: 1 }, crop, output);
  near(left.x, 0); near(left.y, 0); near(right.x, 540); near(right.y, 960);
  for (const size of [[0, 720], [1280, 0], [-1, 720], [NaN, 720], [Infinity, 720]]) {
    assert.throws(() => calculateCrop(...size, 9 / 16), RangeError);
  }
  assert.equal(normalizedToCropPixel({ x: NaN, y: 0.5 }, crop, output), null);
});


test('cover follows the actual container in portrait, landscape, square and viewport changes', () => {
  for (const [vw, vh] of [[390, 844], [393, 852], [270, 585], [844, 390], [500, 500]]) {
    for (const [sw, sh] of [[1280, 720], [720, 1280]]) {
      const crop = calculateCrop(sw, sh, vw / vh);
      const scale = Math.max(vw / sw, vh / sh);
      near(crop.width, vw / scale); near(crop.height, vh / scale);
      const p = normalizedToCropPixel({ x: .5, y: .5 }, crop, { width: vw, height: vh });
      near(p.x, vw / 2); near(p.y, vh / 2);
      const edge = normalizedToCropPixel({x: crop.x / sw, y: crop.y / sh}, crop, {width: vw, height: vh});
      near(edge.x, 0); near(edge.y, 0);
    }
  }
  for (const ratio of [0, -1, NaN, Infinity, undefined]) assert.throws(() => calculateCrop(1280, 720, ratio), RangeError);
});

test('stage uses CSS pixels, preserves off-crop landmarks and follows each new container', async () => {
  const {calculateStage, normalizedToStagePixel} = await import('../src/crop.ts');
  for (const source of [{width: 1280, height: 720}, {width: 720, height: 1280}]) {
    for (const container of [{width: 393, height: 852}, {width: 430, height: 932}, {width: 852, height: 393}]) {
      const stage = calculateStage(source, container), crop = stage.crop;
      assert.equal(stage.width, container.width); assert.equal(stage.height, container.height);
      assert.ok(Math.abs(crop.width / crop.height - container.width / container.height) < 1e-10);
      const center = normalizedToStagePixel({x: .5, y: .5}, stage);
      assert.ok(Math.abs(center.x - container.width / 2) < 1e-8);
      assert.ok(Math.abs(center.y - container.height / 2) < 1e-8);
      const edge = normalizedToStagePixel({x: crop.x / source.width, y: crop.y / source.height}, stage);
      assert.ok(Math.abs(edge.x) < 1e-8 && Math.abs(edge.y) < 1e-8);
      if (crop.x > 0) assert.equal(normalizedToStagePixel({x: 0, y: .5}, stage), null);
      if (crop.y > 0) assert.equal(normalizedToStagePixel({x: .5, y: 0}, stage), null);
    }
  }
});
