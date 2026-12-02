import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ASSET_PATHS, VISION_RESOURCE_VERSION } from '../src/config.ts';

test('resource cache keys track the locked SDK and committed model hashes automatically', async () => {
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
  const manifest = JSON.parse(await readFile(new URL('../public/models/manifest.json', import.meta.url)));
  assert.equal(VISION_RESOURCE_VERSION, pkg.dependencies['@mediapipe/tasks-vision']);
  assert.match(VISION_RESOURCE_VERSION, /^\d+\.\d+\.\d+$/);
  for (const [key, file] of [['faceModel', 'face_landmarker.task'], ['handModel', 'hand_landmarker.task']]) {
    const url = new URL(ASSET_PATHS[key], 'https://example.test');
    assert.equal(url.origin, 'https://example.test');
    assert.equal(url.pathname, `/models/${file}`);
    assert.equal(url.searchParams.get('v'), manifest.models.find(model => model.file === file).sha256);
  }
});
