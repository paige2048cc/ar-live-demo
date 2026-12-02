import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import { SceneRenderer } from '../src/render.ts';
import { ViewPresenter } from '../src/views.ts';

test('one original-direction scene is copied to multiple views, mirroring changes only a CSS class', () => {
  const canvases = [];
  globalThis.document = { createElement() {
    const calls = [], classes = new Set();
    const canvas = { calls, classes, width: 0, height: 0,
      classList: { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } },
      getContext: () => ({ drawImage: (...args) => calls.push(args), clearRect() {} }) };
    canvases.push(canvas); return canvas;
  } };
  const scene = new SceneRenderer();
  const host = document.createElement('canvas');
  const audience = document.createElement('canvas');
  const views = new ViewPresenter([{ canvas: host, mirrored: true }, { canvas: audience, mirrored: false }]);
  const video = { videoWidth: 1280, videoHeight: 720 };
  scene.draw(video); views.present(scene.canvas);
  assert.equal(scene.canvas.calls.length, 1);
  assert.deepEqual(scene.canvas.calls[0], [video, 437.5, 0, 405, 720, 0, 0, 540, 960]);
  assert.equal(host.calls[0][0], scene.canvas); assert.equal(audience.calls[0][0], scene.canvas);
  assert.ok(host.classes.has('is-mirrored')); assert.equal(audience.classes.size, 0);
});

test('main loop skips duplicate video frames, pauses in background, resumes, and stops tracks on exit', async () => {
  const document = Object.assign(new EventTarget(), { hidden: false, querySelector: () => ({ append() {} }),
    createElement: () => video });
  const window = new EventTarget();
  const video = Object.assign(new EventTarget(), { readyState: 2, videoWidth: 1280, videoHeight: 720,
    currentTime: 0, setAttribute() {}, play: async () => {} });
  const frames = new Map(); let id = 0, draws = 0, copies = 0, stopped = 0, starts = 0, detects = 0, closed = 0;
  const start = new EventTarget(), stop = new EventTarget();
  start.focus = () => {};
  const ui = { start, stop, canvas: {}, hud: {}, landmarks: { checked: true }, debug: { checked: true },
    setState(state) { this.state = state; }, setProgress() {}, setTracking() {} };
  const track = new EventTarget();
  const stream = { getVideoTracks: () => [track] };
  const context = vm.createContext({ document, window, AbortController, console,
    requestAnimationFrame(callback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame(key) { frames.delete(key); } });
  const mock = (exports) => new vm.SyntheticModule(Object.keys(exports), function () {
    for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
  }, { context });
  const modules = {
    './style.css': mock({}),
    './camera.ts': mock({ CameraError: Error, startCamera: async () => { starts++; return stream; },
      stopCamera() { stopped++; }, toCameraError: (error) => error }),
    './layout.ts': mock({ createCameraLayout: () => ui }),
    './render.ts': mock({ SceneRenderer: class { canvas = {}; draw() { draws++; } clear() {} } }),
    './views.ts': mock({ ViewPresenter: class { present() { copies++; } clear() {} } }),
    './hud.ts': mock({ DebugHud: class { update() {} reset() {} pause() {} } }),
    './vision.ts': mock({ VisionError: Error, createVisionPipeline: async () => ({
      detect(input) { assert.equal(input, video, 'model receives original video'); detects++; return {}; },
      close() { closed++; },
    }) }),
  };
  const source = await readFile(new URL('../src/main.ts', import.meta.url), 'utf8');
  const entry = new vm.SourceTextModule(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText, { context });
  await entry.link((name) => modules[name]); await entry.evaluate();
  const settle = () => new Promise((resolve) => setImmediate(resolve));
  const advance = () => { const [key, callback] = frames.entries().next().value; frames.delete(key); callback(); };
  assert.equal(starts, 0, 'no camera request on page load');
  start.dispatchEvent(new Event('click')); await settle();
  assert.equal(ui.state, 'running'); advance(); advance();
  assert.equal(draws, 1, 'same decoded frame is rendered once');
  assert.equal(detects, 1, 'same decoded frame is inferred once');
  video.currentTime = 0.033; advance(); assert.equal(draws, 2); assert.equal(copies, 2);
  document.hidden = true; document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(ui.state, 'paused'); assert.equal(frames.size, 0);
  document.hidden = false; document.dispatchEvent(new Event('visibilitychange')); await settle();
  assert.equal(ui.state, 'running'); assert.equal(frames.size, 1);
  advance(); assert.equal(draws, 2);
  video.currentTime = 0.067; advance(); assert.equal(draws, 3);
  assert.equal(detects, 3);
  window.dispatchEvent(new Event('pagehide')); assert.equal(frames.size, 0); assert.equal(ui.state, 'idle');
  assert.equal(stopped, 1);
  assert.equal(closed, 1);
});

test('landmark rendering maps full-video coordinates and omits cropped-out points without deleting them', () => {
  const arcs = [];
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({
    drawImage() {}, beginPath() {}, moveTo() {}, arc(...args) { arcs.push(args); }, fill() {}, stroke() {},
  }) }) };
  const points = Object.freeze([Object.freeze({ x: 0.5, y: 0.5 }), Object.freeze({ x: 0.1, y: 0.5 })]);
  const result = { faceLandmarks: [points], hands: [] };
  const scene = new SceneRenderer();
  scene.draw({ videoWidth: 1280, videoHeight: 720 }, result);
  assert.equal(arcs.length, 1); assert.equal(arcs[0][0], 270); assert.equal(arcs[0][1], 480);
  assert.equal(result.faceLandmarks[0].length, 2);
  scene.draw({ videoWidth: 1280, videoHeight: 720 }, result, false);
  assert.equal(arcs.length, 1, 'turning off landmarks leaves the perception result untouched');
});


test('hand points and connections use the same crop mapping, including at portrait edges', () => {
  const arcs = [], lines = [];
  globalThis.document = { createElement: () => ({ width: 0, height: 0, getContext: () => ({
    drawImage() {}, beginPath() {}, moveTo() {}, lineTo(...args) { lines.push(args); },
    arc(...args) { arcs.push(args); }, fill() {}, stroke() {},
  }) }) };
  const insideLeft = 437.5 / 1280;
  const points = Object.freeze([Object.freeze({ x: insideLeft, y: 0.5 }),
    Object.freeze({ x: 0.5, y: 0.5 }), Object.freeze({ x: 0.1, y: 0.5 })]);
  const result = { faceLandmarks: [], hands: [{ landmarks: points, handedness: 'Left', confidence: 1 }] };
  const scene = new SceneRenderer();
  scene.draw({ videoWidth: 1280, videoHeight: 720 }, result);
  assert.equal(arcs.length, 2); assert.equal(arcs[0][0], 0); assert.equal(arcs[1][0], 270);
  assert.deepEqual(lines, [[270, 480]], 'connections with cropped-out endpoints are omitted');
  assert.equal(result.hands[0].landmarks.length, 3);
});
