import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mainFixture } from './helpers/main-fixture.mjs';
import { CameraError } from '../src/camera.ts';
import { VisionError } from '../src/vision.ts';
import { SceneRenderer } from '../src/render.ts';
import { ViewPresenter } from '../src/views.ts';

test('one original-direction scene is copied to multiple views, mirroring changes only a CSS class', () => {
  const canvases = [];
  globalThis.document = { createElement() {
    const calls = [], classes = new Set();
    const canvas = { calls, classes, width: 0, height: 0,
      classList: { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } },
      getContext: () => ({ setTransform() {}, drawImage: (...args) => calls.push(args), clearRect() {} }) };
    canvases.push(canvas); return canvas;
  } };
  const scene = new SceneRenderer();
  const host = document.createElement('canvas');
  const audience = document.createElement('canvas');
  const views = new ViewPresenter([{ canvas: host, mirrored: true }, { canvas: audience, mirrored: false }]);
  const video = { videoWidth: 1280, videoHeight: 720 };
  scene.draw(video, { width: 540, height: 960 }); views.present(scene.canvas);
  assert.equal(scene.canvas.calls.length, 1);
  assert.deepEqual(scene.canvas.calls[0], [video, 437.5, 0, 405, 720, 0, 0, 540, 960]);
  assert.equal(host.calls[0][0], scene.canvas); assert.equal(audience.calls[0][0], scene.canvas);
  assert.ok(host.classes.has('is-mirrored')); assert.equal(audience.classes.size, 0);
});

async function trackingFixture(options = {}, autoSend = true) {
  const { GiftRegistry } = await import('../src/gifts/registry.ts');
  const registry = new GiftRegistry([{ id: 'test', name: 'Test', price: 0, icon: '/assets/test.svg', prompt: 'Test',
    durationMs: 30000, isAr: true, onEnter() {}, onFrame() {}, onExit() {} }]);
  return mainFixture({ ...options, registry, search: autoSend ? '?gift=test' : '' });
}

test('main loop skips duplicate video frames, pauses in background, resumes, and stops tracks on exit', async () => {
  const app = await trackingFixture();
  assert.equal(app.counts.starts, 0);
  await app.start();
  await app.frame(0); await app.frame(16);
  assert.equal(app.counts.draws, 2); assert.equal(app.counts.detects, 0);
  app.video.currentTime = 0.033; await app.frame(32); await app.frame(48);
  assert.equal(app.counts.draws, 4); assert.equal(app.counts.copies, 8);
  app.hide(); assert.equal(app.ui.state, 'paused'); assert.equal(app.frames.size, 0);
  await app.show(); assert.equal(app.ui.state, 'running'); assert.equal(app.frames.size, 1);
  app.advance(100000); assert.equal(app.counts.draws, 5, 'background time is excluded from stall detection');
  app.video.currentTime = 0.067; app.advance(100016);
  assert.equal(app.counts.detects, 2);
  app.window.dispatchEvent(new Event('pagehide'));
  assert.equal(app.frames.size, 0); assert.equal(app.ui.state, 'idle');
  assert.equal(app.counts.stops, 1); assert.equal(app.counts.closed, 1);
});

test('landmark rendering maps full-video coordinates and omits cropped-out points without deleting them', () => {
  const arcs = [];
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({
    setTransform() {}, drawImage() {}, beginPath() {}, moveTo() {}, arc(...args) { arcs.push(args); }, fill() {}, stroke() {},
  }) }) };
  const points = Object.freeze([Object.freeze({ x: 0.5, y: 0.5 }), Object.freeze({ x: 0.1, y: 0.5 })]);
  const result = { faceLandmarks: [points], hands: [] };
  const scene = new SceneRenderer();
  scene.draw({ videoWidth: 1280, videoHeight: 720 }, { width: 540, height: 960 }, result);
  assert.equal(arcs.length, 1); assert.equal(arcs[0][0], 270); assert.equal(arcs[0][1], 480);
  assert.equal(result.faceLandmarks[0].length, 2);
  scene.draw({ videoWidth: 1280, videoHeight: 720 }, { width: 540, height: 960 }, result, false);
  assert.equal(arcs.length, 1, 'turning off landmarks leaves the perception result untouched');
});


test('hand points and connections use the same crop mapping, including at portrait edges', () => {
  const arcs = [], lines = [];
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({
    setTransform() {}, drawImage() {}, beginPath() {}, moveTo() {}, lineTo(...args) { lines.push(args); },
    arc(...args) { arcs.push(args); }, fill() {}, stroke() {},
  }) }) };
  const insideLeft = 437.5 / 1280;
  const points = Object.freeze([Object.freeze({ x: insideLeft, y: 0.5 }),
    Object.freeze({ x: 0.5, y: 0.5 }), Object.freeze({ x: 0.1, y: 0.5 })]);
  const result = { faceLandmarks: [], hands: [{ landmarks: points, handedness: 'Left', confidence: 1 }] };
  const scene = new SceneRenderer();
  scene.draw({ videoWidth: 1280, videoHeight: 720 }, { width: 540, height: 960 }, result);
  assert.equal(arcs.length, 2); assert.equal(arcs[0][0], 0); assert.equal(arcs[1][0], 270);
  assert.deepEqual(lines, [[270, 480]], 'connections with cropped-out endpoints are omitted');
  assert.equal(result.hands[0].landmarks.length, 3);
});


test('insecure and unsupported contexts show an error without requesting a camera', async () => {
  for (const code of ['insecure', 'unsupported']) {
    const app = await mainFixture({ unavailable: new CameraError(code) });
    assert.equal(app.ui.state, 'error'); assert.equal(app.counts.starts, 0);
    assert.ok(app.ui.message.length > 30); assert.equal(app.frames.size, 0);
  }
});

test('permission, missing-device, busy-device and model failures reach the visible error state', async () => {
  for (const code of ['denied', 'missing', 'busy']) {
    const app = await mainFixture({ cameraError: new CameraError(code) });
    await app.start(); assert.equal(app.ui.state, 'error');
    assert.equal(app.ui.message, new CameraError(code).message); assert.equal(app.frames.size, 0);
  }
  const app = await trackingFixture({ initError: new VisionError('The hand model could not load or is invalid.') });
  await app.start(); await app.frame(0); await app.frame(16);
  app.video.currentTime = .033; await app.frame(32);
  assert.equal(app.ui.state, 'running'); assert.match(app.ui.tracking.tracking.error, /hand model/); assert.equal(app.counts.stops, 0); app.stop();
});

test('a stalled foreground camera becomes a retryable error instead of a frozen preview', async () => {
  const app = await trackingFixture(); await app.start(); await app.frame(0); await app.frame(9999);
  assert.equal(app.ui.state, 'running'); app.advance(10000);
  assert.equal(app.ui.state, 'error'); assert.match(app.ui.message, /stopped delivering frames/);
  assert.equal(app.counts.stops, 1); assert.equal(app.counts.closed, 1); assert.equal(app.frames.size, 0);
  await app.start(); assert.equal(app.ui.state, 'running'); app.stop();
});

test('cleanup exceptions never hide the original error and do not prevent a retry', async () => {
  const options = { detectError: new VisionError('Face tracking could not process this frame.'), closeError: true, clearError: true };
  const app = await trackingFixture(options); await app.start(); await app.frame(0); await app.frame(16); app.video.currentTime = .033; await app.frame(32);
  assert.equal(app.ui.state, 'error'); assert.match(app.ui.message, /Face tracking could not process/);
  assert.equal(app.counts.stops, 1); assert.equal(app.counts.closed, 1);
  assert.equal(app.counts.warnings, 2); assert.equal(app.counts.resets, 2);
  Object.assign(options, { detectError: null, closeError: false, clearError: false });
  await app.start(); assert.equal(app.ui.state, 'running'); app.stop();
});

test('track termination, video errors and failed foreground playback all produce clear messages', async () => {
  const ended = await mainFixture(); await ended.start();
  ended.track.dispatchEvent(new Event('ended'));
  assert.equal(ended.ui.state, 'error'); assert.match(ended.ui.message, /interrupted/);
  const video = await mainFixture(); await video.start();
  video.video.dispatchEvent(new Event('error')); assert.equal(video.ui.state, 'error');
  const resume = await mainFixture({ resumeError: new DOMException('Permission revoked', 'NotAllowedError') });
  await resume.start(); resume.hide(); await resume.show();
  assert.equal(resume.ui.state, 'error'); assert.match(resume.ui.message, /access was denied/);
});

test('canceling model initialization releases the camera and closes an eventual late pipeline', async () => {
  let release;
  const app = await trackingFixture({ initPromise: new Promise(resolve => { release = resolve; }) });
  await app.start(); assert.equal(app.ui.state, 'running'); await app.frame(0); await app.frame(16);
  assert.equal(app.counts.draws, 2); assert.equal(app.counts.detects, 0);
  app.stop(); assert.equal(app.ui.state, 'idle'); assert.equal(app.counts.stops, 1);
  release(app.pipeline); await app.settle();
  assert.equal(app.counts.closed, 1); assert.equal(app.ui.state, 'idle'); assert.equal(app.frames.size, 0);
});


test('hidden audience copy is skipped on mobile and resumes from the shared source on desktop', () => {
  let desktop = false;
  const calls = [];
  const canvas = role => ({ width: 0, height: 0, classList: { toggle() {} },
    getContext: () => ({ setTransform() {}, drawImage: source => calls.push([role, source]), clearRect() {} }) });
  const presenter = new ViewPresenter([{ canvas: canvas('audience'), mirrored: false, enabled: () => desktop },
    { canvas: canvas('host'), mirrored: true }]);
  const source = { width: 540, height: 960 };
  presenter.present(source);
  assert.deepEqual(calls, [['host', source]]);
  desktop = true; presenter.present(source);
  assert.deepEqual(calls.slice(1), [['audience', source], ['host', source]]);
});


test('resizing the container changes the shared crop, buffer and landmark projection together', () => {
  const arcs = [], images = [];
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({
    setTransform() {}, drawImage(...args) { images.push(args); }, beginPath() {}, moveTo() {}, arc(...args) { arcs.push(args); }, fill() {}, stroke() {},
  }) }) };
  const scene = new SceneRenderer(), video = { videoWidth: 1280, videoHeight: 720 };
  const perception = { faceLandmarks: [[{ x: .5, y: .5 }]], hands: [] };
  for (const size of [{width: 270, height: 585}, {width: 390, height: 844}, {width: 844, height: 390}]) {
    const crop = scene.draw(video, size, perception);
    assert.ok(Math.abs(crop.width / crop.height - size.width / size.height) < 1e-8);
    assert.equal(scene.canvas.width, 540); assert.equal(scene.canvas.height, Math.round(540 * size.height / size.width));
    assert.ok(Math.abs(arcs.at(-1)[0] - size.width / 2) < 1e-8); assert.ok(Math.abs(arcs.at(-1)[1] - size.height / 2) < 1e-8);
    assert.deepEqual(images.at(-1).slice(1), [crop.x, crop.y, crop.width, crop.height, 0, 0, size.width, size.height]);
  }
});

test('page opening prepares resources without camera permission; pending AI never blocks camera frames', async () => {
  let release;
  const app = await trackingFixture({initPromise: new Promise(resolve => {release = resolve;})});
  assert.equal(app.counts.preloads, 1); assert.equal(app.counts.starts, 0);
  await app.start(); await app.frame(0); await app.frame(16);
  app.video.currentTime = .033; await app.frame(32);
  assert.equal(app.counts.draws, 3); assert.equal(app.counts.copies, 6);
  assert.equal(app.counts.detects, 0); assert.equal(app.counts.handLoads, 0);
  release(app.pipeline); await app.settle();
  app.video.currentTime = .067; await app.frame(48);
  assert.equal(app.counts.detects, 1); assert.equal(app.counts.handLoads, 0);
  await app.frame(64); assert.equal(app.counts.handLoads, 1);
  app.stop();
});

test('pre-gift preview stays native and starts tracking only after a gift is sent', async () => {
  const app = await trackingFixture({}, false);
  await app.start();
  assert.equal(app.ui.nativePreview, true);
  await app.frame(0); await app.frame(16);
  app.video.currentTime = .033;
  await app.frame(32); await app.frame(48);
  assert.equal(app.ui.nativePreview, true);
  assert.equal(app.counts.detects, 0);
  assert.equal(app.counts.handLoads, 0);

  app.giftEvents.receive('test', 'audience');
  await app.settle();
  app.video.currentTime = .067;
  await app.frame(64); await app.frame(80);
  assert.equal(app.ui.nativePreview, false);
  app.video.currentTime = .1;
  await app.frame(96); await app.frame(112);
  assert.equal(app.counts.detects, 1);
  assert.equal(app.counts.handLoads, 1);
  app.stop();
});

test('resize reprojects the cached result without new inference or a new video frame', async () => {
  const app = await mainFixture(); await app.start(); await app.frame(0); await app.frame(16);
  app.video.currentTime = .033; await app.frame(32); await app.frame(48);
  const detects = app.counts.detects, draws = app.counts.draws;
  app.resize({width: 844, height: 390}); await app.frame(64);
  assert.equal(app.counts.detects, detects); assert.equal(app.counts.draws, draws + 1);
  app.resize({width: 393, height: 852}); await app.frame(80);
  assert.equal(app.counts.detects, detects); assert.equal(app.counts.draws, draws + 2);
  app.stop();
});

test('URL gift waits for camera presentation, fires once per session and ignores invalid IDs safely', async()=> {
  const {GiftRegistry}=await import('../src/gifts/registry.ts');
  const runs=[];
  const registry=new GiftRegistry([{id:'test',name:'Test',price:1,icon:'/assets/test.svg',prompt:'Test prompt',durationMs:0,isAr:true,
    onEnter(){runs.push('enter');},onFrame(){},onExit(){runs.push('exit');}}]);
  const app=await mainFixture({search:'?gift=test',registry});
  assert.equal(runs.length,0);await app.start();assert.equal(runs.length,0);
  await app.frame(0);await app.frame(16);assert.deepEqual(runs,['enter','exit']);
  app.video.currentTime=.03;await app.frame(32);assert.equal(runs.length,2);
  app.stop();await app.start();await app.frame(100);assert.deepEqual(runs,['enter','exit','enter','exit']);app.stop();
  const invalid=await mainFixture({search:'?gift=missing',registry});await invalid.start();await invalid.frame(0);
  assert.equal(invalid.ui.state,'running');assert.equal(invalid.counts.warnings,1);invalid.stop();
});

test('a running gift animates once per rAF on the single shared scene without extra inference',async()=> {
  const {GiftRegistry}=await import('../src/gifts/registry.ts');const calls=[];
  const registry=new GiftRegistry([{id:'test',name:'Test',price:1,icon:'/assets/test.svg',prompt:'Test',durationMs:1000,isAr:true,
    onEnter(){},onFrame(frame){calls.push(frame.timestampMs);},onExit(){}}]);
  const app=await mainFixture({search:'?gift=test',registry});await app.start();await app.frame(0);await app.frame(16);await app.frame(32);
  assert.deepEqual(calls,[16,32]);assert.equal(app.counts.detects,0);assert.equal(app.counts.draws,3);assert.equal(app.counts.copies,6);
  app.video.currentTime=.03;await app.frame(48);assert.deepEqual(calls,[16,32,48]);assert.equal(app.counts.detects,1);app.stop();
});
