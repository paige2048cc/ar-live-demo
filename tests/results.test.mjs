import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDownloadMode, coldResourceUrl, taskDownloadMode } from '../src/download-mode.ts';
import { identifyEnvironment, formatResults, cacheSummary } from '../src/results.ts';
import { copyOrFallback } from '../src/results-controls.ts';

test('cold mode preserves version/hash, uses fresh run and task keys, and leaves normal URLs untouched', () => {
  const path = '/models/face_landmarker.task?v=sha#fragment';
  assert.equal(coldResourceUrl(path, createDownloadMode('')), path);
  assert.equal(createDownloadMode('?cold=0').cold, false);
  const first = createDownloadMode('?cold=1'), second = createDownloadMode('?cold=1');
  assert.notEqual(first.nonce, second.nonce);
  const url = new URL(coldResourceUrl(path, first), 'https://example.test');
  assert.equal(url.origin, 'https://example.test'); assert.equal(url.searchParams.get('v'), 'sha');
  assert.equal(url.hash, '#fragment'); assert.equal(url.searchParams.get('_cold'), first.nonce);
  assert.notEqual(taskDownloadMode(first).nonce, taskDownloadMode(first).nonce);
});

test('clipboard success, absence, rejection and synchronous throw preserve the exact frozen report', async () => {
  const text = 'Device: iPhone 15 Pro\nFace: 12.3 ms'; let written, fallback;
  assert.equal(await copyOrFallback(text, async value => { written = value; }, value => { fallback = value; }), true);
  assert.equal(written, text); assert.equal(fallback, undefined);
  for (const write of [undefined, async () => { throw new Error('NotAllowedError'); }, () => { throw new Error('Unavailable'); }]) {
    assert.equal(await copyOrFallback(text, write, value => { fallback = value; }), false);
    assert.equal(fallback, text);
  }
});

test('browser identification never invents an exact iPhone model and includes reported versions', () => {
  const env = identifyEnvironment('Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 Version/27.2 Mobile/15E148 Safari/604.1');
  assert.equal(env.device, 'iPhone (enter exact model)'); assert.equal(env.os, 'iOS 27.2.1'); assert.equal(env.browser, 'Safari 27.2');
  assert.match(identifyEnvironment('Mozilla/5.0 Chrome/158.0.8127.91 Safari/537.36').browser, /Chrome 158/);
});

test('plain text report starts with metadata, retains startup details and current metrics, and explains cold limits', () => {
  const startup = {startedAt: '2026-12-03T00:00:00.000Z', coldMode: true, status: 'complete', startFromNavigationMs: 120,
    stages: {faceDownload: {startMs: 5, durationMs: 50}}, milestones: {}, firstContentfulPaintMs: 100,
    runtimeRequests: [{cacheHit: 'no', url: '/models/face_landmarker.task?v=sha&_cold=random'}]};
  const report = formatResults({environment: {device: 'iPhone 15 Pro', os: 'iOS 27.2.1', browser: 'Safari 27.2', userAgent: 'test'},
    viewport: {width: 393, height: 852}, exportedAt: '2026-12-03T00:00:10.000Z', fps: 17, expressions: {jawOpen: .2},
    crop: {x: 10, y: 0, width: 332, height: 720}, frame: {startup, delegates: {face: 'GPU', hand: 'CPU'}, timings: {faceMs: 18, handMs: 35},
      sourceSize: {width: 1280, height: 720}, timestampMs: 999, faceCount: 1, handCount: 0, hands: []}});
  assert.ok(report.startsWith('Device model: iPhone 15 Pro\nOperating system: iOS 27.2.1\nBrowser version: Safari 27.2'));
  for (const text of ['393 x 852', 'Face GPU; Hand CPU', 'Measurement time: 2026-12-03', 'Cold download mode: ON', 'does not clear browser compilation caches',
    'Face model fetch: 50.000 ms', 'FPS (last 1s): 17.0', 'RAW STARTUP DATA', '_cold=random', '"jawOpen":0.2']) assert.ok(report.includes(text), text);
  assert.equal(cacheSummary(undefined), 'Unknown — resource timing unavailable');
  assert.match(cacheSummary({...startup, runtimeRequests: [{cacheHit: 'yes'}, {cacheHit: 'no'}]}), /^Mixed/);
});
