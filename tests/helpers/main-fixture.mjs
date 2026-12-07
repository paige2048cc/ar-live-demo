import { GiftEvents } from '../../src/events.ts';
import { GiftParameters } from '../../src/gifts/parameters.ts';
import { GiftScheduler } from '../../src/gifts/scheduler.ts';
import { testRegistry } from './gift-registry.mjs';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import { CameraError, toCameraError } from '../../src/camera.ts';
import { VisionError } from '../../src/vision.ts';

export async function mainFixture(options = {}) {
  let giftEvents;
  const registry = options.registry ?? testRegistry;
  const video = Object.assign(new EventTarget(), { readyState: 2, videoWidth: 1280, videoHeight: 720,
    currentTime: 0, setAttribute() {}, play: async () => { if (options.resumeError) throw options.resumeError; } });
  const document = Object.assign(new EventTarget(), { hidden: false,
    querySelector: () => ({ append() {} }), createElement: () => video });
  let onViewportChange;
  const window = Object.assign(new EventTarget(), {location: {search: options.search ?? ''}}), frames = new Map();
  const counts = { starts: 0, stops: 0, draws: 0, copies: 0, detects: 0, closed: 0, warnings: 0, resets: 0, updates: 0, preloads: 0, handLoads: 0 };
  const start = new EventTarget(), stop = new EventTarget(); start.focus = () => {};
  const ui = { start, stop, video, fullscreenView: false, nativePreview: false, setNativePreview(value) { this.nativePreview = value; }, views: [{ canvas: {}, mirrored: false }, { canvas: {}, mirrored: true }], hudContainers: [{}, {}], landmarks: { checked: true }, debug: { checked: true },
    setGiftStatus(status) { this.giftStatus = status; }, getObstacles() { return []; },
    setState(state, message = '') { this.state = state; this.message = message; }, getViewportSize: () => options.viewport ?? ({ width: 390, height: 844 }), onViewportChange(listener) { onViewportChange = listener; return () => {}; }, setProgress() {}, setTracking(result) { this.tracking = result; }, dispose() {} };
  const track = new EventTarget(), stream = { getVideoTracks: () => [track] };
  const pipeline = { detect(input, timestampMs, stage) {
    if (input !== video) throw new Error('Model did not receive the full original video.');
    if (options.detectError) throw options.detectError;
    counts.detects++; return {timestampMs, stage, tracking: {face: 'ready', hand: counts.handLoads ? 'ready' : 'waiting'}, sourceSize: {width: 1280, height: 720}};
  }, loadHands: async () => { counts.handLoads++; }, close() { counts.closed++; if (options.closeError) throw new Error('Task close failed'); } };
  let id = 0;
  const context = vm.createContext({ document, window, AbortController, Error, URLSearchParams,
    console: { log() {}, warn() { counts.warnings++; } },
    requestAnimationFrame(callback) { frames.set(++id, callback); return id; },
    cancelAnimationFrame(key) { frames.delete(key); } });
  const mock = exports => new vm.SyntheticModule(Object.keys(exports), function () {
    for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
  }, { context });
  const modules = {
    './gifts/catalog.ts': mock({giftRegistry: registry}),
    './events.ts': mock({GiftEvents: class extends GiftEvents { constructor(registry) { super(registry); giftEvents = this; } }}), './gifts/parameters.ts': mock({GiftParameters}), './gifts/scheduler.ts': mock({GiftScheduler}),
    './crop.ts': mock(await import('../../src/crop.ts')),
    './metrics.ts': mock({ StartupMeasurement: class { recordRoomPresentation() {} record() {} mark() {} finish() {} logReport() {} } }),
    './style.css': mock({}), './config.ts': mock({ FRAME_STALL_TIMEOUT_MS: 10000 }),
    './camera.ts': mock({ CameraError, toCameraError, getCameraAvailabilityError: () => options.unavailable ?? null,
      startCamera: async () => { counts.starts++; if (options.cameraError) throw options.cameraError; return stream; },
      stopCamera() { counts.stops++; } }),
    './layout.ts': mock({ createCameraLayout: () => ui }),
    './render.ts': mock({ SceneRenderer: class { canvas = {}; drawingContext = {save() {}, restore() {}}; draw() { counts.draws++; }
      clear() { if (options.clearError) throw new Error('Canvas lost'); } } }),
    './views.ts': mock({ ViewPresenter: class { constructor(views) { this.views = views; } present() { counts.copies += this.views.filter(view => !view.enabled || view.enabled()).length; } clear() {} } }),
    './hud.ts': mock({ DebugHud: class { update() { counts.updates++; } updateGifts() {} reset() { counts.resets++; } pause() {} dispose() {} } }),
    './vision.ts': mock({ VisionError, preloadHandModel: () => Promise.resolve(new Uint8Array()), preloadVisionResources() { counts.preloads++; return {state: 'ready', dispose() {}}; }, waitingPerception(video, timestampMs, measurement, error, stage) { return {timestampMs, stage, sourceSize: {width: 1280, height: 720}, tracking: {face: error ? 'error' : 'loading', hand: 'waiting', error}}; }, createVisionPipeline: async () => {
      if (options.initError) throw options.initError;
      return options.initPromise ?? pipeline;
    } }),
  };
  const source = await readFile(new URL('../../src/main.ts', import.meta.url), 'utf8');
  const entry = new vm.SourceTextModule(ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText, { context });
  await entry.link(name => modules[name]); await entry.evaluate();
  const settle = () => new Promise(resolve => setImmediate(resolve));
  return { giftEvents, ui, video, document, window, frames, counts, track, pipeline, settle,
    resize(size) { options.viewport = size; onViewportChange(); },
    async frame(timestamp) { for (const [key, callback] of [...frames]) { if (frames.delete(key)) callback(timestamp); } await settle(); },
    async start() { start.dispatchEvent(new Event('click')); await settle(); },
    stop() { stop.dispatchEvent(new Event('click')); },
    advance(timestamp) { const [key, callback] = frames.entries().next().value; frames.delete(key); callback(timestamp); },
    hide() { document.hidden = true; document.dispatchEvent(new Event('visibilitychange')); },
    async show() { document.hidden = false; document.dispatchEvent(new Event('visibilitychange')); await settle(); },
  };
}
