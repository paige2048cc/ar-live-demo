import { test } from 'node:test';
import assert from 'node:assert/strict';
import { StartupMeasurement, requestDuration } from '../src/metrics.ts';
import { VisionPipeline } from '../src/vision.ts';
import { DebugHud } from '../src/hud.ts';
import { calculateCrop } from '../src/crop.ts';

test('runtime download duration merges overlapping requests and excludes gaps', () => {
  assert.equal(requestDuration([]), null);
  assert.deepEqual(requestDuration([{startMs: 10, durationMs: 30}, {startMs: 20, durationMs: 30}, {startMs: 70, durationMs: 10}]),
    {startMs: 10, durationMs: 50});
});

test('startup spans freeze first values and runtime entries are scoped to this run and same origin', t => {
  let now = 100; const entries = [];
  t.mock.method(performance, 'now', () => now);
  t.mock.method(performance, 'getEntriesByType', type => type === 'resource' ? entries : [{name: 'first-contentful-paint', startTime: 30}]);
  t.mock.method(console, 'info', () => {}); t.mock.method(console, 'table', () => {});
  const previousLocation = globalThis.location;
  globalThis.location = { origin: 'https://example.test' };
  t.after(() => { if (previousLocation === undefined) delete globalThis.location; else globalThis.location = previousLocation; });
  const measure = new StartupMeasurement();
  const resource = (startTime, responseEnd, name, transferSize = 1000) => ({name, startTime, responseEnd, transferSize, encodedBodySize: 700, decodedBodySize: 1400});
  entries.push(resource(10, 20, 'https://example.test/mediapipe/wasm/old.wasm'),
    resource(110, 160, 'https://example.test/mediapipe/wasm/runtime.wasm?v=1'),
    resource(140, 200, 'https://example.test/mediapipe/wasm/runtime.wasm?v=1', 0),
    resource(105, 115, 'https://example.test/mediapipe/wasm/loader.js'),
    resource(120, 130, 'https://example.test/models/face.task'),
    resource(120, 130, 'https://other.test/mediapipe/wasm/external.wasm'));
  measure.record('faceDownload', 110, 125); measure.record('faceDownload', 200, 300);
  measure.captureRuntimeRequests(); now = 230; measure.mark('faceReady'); measure.mark('handReady'); measure.mark('cameraVisible'); measure.logReport();
  const result = measure.snapshot();
  assert.equal(result.stages.faceDownload.durationMs, 15);
  assert.equal(result.stages.wasmDownload.durationMs, 90);
  assert.equal(result.stages.wasmLoaderDownload.durationMs, 10);
  assert.equal(result.runtimeRequests.length, 3); assert.equal(result.runtimeCache, 'zero-byte transfers observed');
  assert.equal(result.milestones.cameraVisible, 130); assert.equal(result.firstContentfulPaintMs, 30);
  assert.equal(result.status, 'complete'); measure.finish('canceled'); assert.equal(measure.snapshot().status, 'complete');
  assert.match(console.info.mock.calls.at(-1).arguments[0], /^\[N1 startup\] \{/);
});

test('canceled and failed runs keep partial timings without claiming missing data is zero', t => {
  t.mock.method(console, 'info', () => {}); t.mock.method(console, 'table', () => {});
  t.mock.method(performance, 'getEntriesByType', () => []);
  const measure = new StartupMeasurement(); measure.record('faceDownload', 1, 10); measure.finish('failed');
  measure.record('handInit', 10, 20); measure.finish('canceled');
  const report = measure.snapshot();
  assert.equal(report.status, 'failed'); assert.equal(report.stages.handInit, undefined);
  assert.equal(report.stages.wasmDownload, undefined); assert.equal(report.runtimeCache, 'unavailable');
});

test('first inference timing stays frozen while later frame timing continues to change', t => {
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  t.mock.method(performance, 'getEntriesByType', () => []);
  t.mock.method(console, 'info', () => {});
  const measurement = new StartupMeasurement();
  let faceDuration = 4;
  const face = { detectForVideo() { now += faceDuration; return {faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: []}; }, close() {} };
  const hand = { detectForVideo() { now += 8; return {landmarks: [], handedness: []}; }, close() {} };
  const pipeline = new VisionPipeline(face, hand, {face: 'GPU', hand: 'GPU'}, measurement);
  const video = {videoWidth: 1280, videoHeight: 720};
  const first = pipeline.detect(video, 1); faceDuration = 2; const later = pipeline.detect(video, 2);
  assert.equal(first.startup.stages.firstFrameInference.durationMs, 12);
  assert.equal(later.startup.stages.firstFaceInference.durationMs, 4); assert.equal(later.timings.faceMs, 2);
  assert.equal(later.startup.milestones.faceReady, 4); assert.equal(later.startup.milestones.handReady, 12);
  assert.equal(console.info.mock.calls.filter(call => call.arguments[0].startsWith('[N1 timing]')).length, 3, 'only first-frame stage timings are logged');
});

test('HUD displays startup measurements from perception, with unavailable fields shown as dashes', () => {
  const fields = new Map();
  const container = {innerHTML: '', querySelector(selector) { if (!fields.has(selector)) fields.set(selector, {textContent: '', value: 0, addEventListener() {}}); return fields.get(selector); }};
  globalThis.window = {innerWidth: 393, innerHeight: 852};
  const hud = new DebugHud(container);
  hud.update({timestampMs: 1, sourceSize: {width: 1280, height: 720}, hasFace: false, faceCount: 0, handCount: 0, hands: [], faceBlendshapes: [],
    timings: {faceMs: 3, handMs: 5}, delegates: {face: 'GPU', hand: 'CPU'},
    startup: {startedAt: 'test', status: 'complete', stages: {faceDownload: {startMs: 0, durationMs: 123.456}}, milestones: {}, firstContentfulPaintMs: null,
      runtimeCache: 'unavailable', runtimeRequests: []}}, calculateCrop(1280, 720, 393 / 852));
  assert.equal(fields.get('[data-startup="faceDownload"]').textContent, '123.5 ms');
  assert.equal(fields.get('[data-startup="wasmDownload"]').textContent, '—');
  assert.equal(fields.get('[data-startup="status"]').textContent, 'Run test · complete');
});

test('room presentation excludes waiting before the user enters LIVE', t => {
  t.mock.method(console, 'info', () => {});
  const measure = new StartupMeasurement();
  measure.recordRoomPresentation(46000, 46016);
  measure.recordRoomPresentation(50000, 51000);
  assert.equal(measure.snapshot().milestones.liveRoomVisible, 16);
});
