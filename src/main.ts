import { giftRegistry } from './gifts/catalog.ts';
import { GiftEvents } from './events.ts';
import { GiftParameters } from './gifts/parameters.ts';
import { GiftScheduler } from './gifts/scheduler.ts';
import './style.css';
import { CameraError, getCameraAvailabilityError, startCamera, stopCamera, toCameraError } from './camera.ts';
import { calculateStage } from './crop.ts';
import type { BreathControls } from './gifts/particle-fire/breath-controls.ts';
import type { ParticleFireTest } from './experiments/particle-fire/f0.ts';
import type { PerceptionResult } from './vision.ts';
import { FRAME_STALL_TIMEOUT_MS } from './config.ts';
import { createCameraLayout, type AppState } from './layout.ts';
import { SceneRenderer } from './render.ts';
import { ViewPresenter } from './views.ts';
import { DebugHud } from './hud.ts';
import { StartupMeasurement } from './metrics.ts';
import { createVisionPipeline, preloadVisionResources, waitingPerception, VisionError, type VisionPipeline, type VisionPreload } from './vision.ts';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Application container is missing.');
let measurement: StartupMeasurement | null = null;
let firstPresented = false;
const giftEvents = new GiftEvents(giftRegistry);
const giftParameters = new GiftParameters(giftRegistry);
const ui = createCameraLayout(root, (enteredAt) => {
  const current = measurement;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (current && current === measurement) { current.recordRoomPresentation(enteredAt); current.logReport(); }
  }));
}, giftRegistry, giftEvents);
const gifts = new GiftScheduler(giftRegistry, giftEvents, giftParameters, () => {
  if (!latestPerception) throw new Error('Camera stage is not ready.');
  return latestPerception.stage;
});
const huds = ui.hudContainers.map((container) => new DebugHud(container, {registry: giftRegistry, parameters: giftParameters, scheduler: gifts}));
let debugGiftTriggered = false;
// Keep the full camera input attached for Safari; only the canvas is visible.
const video = document.createElement('video');
video.className = 'source-video';
video.setAttribute('aria-hidden', 'true');
video.tabIndex = -1;
root.append(video);

let state: AppState = 'idle';
let stream: MediaStream | null = null;
let pending: AbortController | null = null;
let renderer: SceneRenderer | null = null;
let presenter: ViewPresenter | null = null;
let vision: VisionPipeline | null = null;
let animationFrame: number | null = null;
let lastVideoTime = -1;
let lastFrameAt: number | null = null;
let preparation: VisionPreload | null = null;
let faceError: string | null = null;
let handsRequested = false;
const deferredTracking = new Set<number>();
let stageDirty = true;
let latestPerception: PerceptionResult | null = null;
let blowTest: ParticleFireTest | null = null;
let disposed = false;
const f0Mode = new URLSearchParams(window.location.search).get('fire-test') === '1';
if (f0Mode) {
  const host = root.querySelector<HTMLElement>('[data-viewport="host"]');
  if (host) void import('./experiments/particle-fire/f0.ts').then(({ ParticleFireTest }) => {
    if (disposed) return;
    blowTest = new ParticleFireTest(host);
    blowTest.setRunning(state === 'running');
    ui.landmarks.checked = false;
    for (const note of root.querySelectorAll('.permission-note, [data-camera-guide] span')) {
      note.textContent = 'Start the camera, then enable the microphone in the F0 panel. Analysis stays in this browser.';
    }
  }).catch(error => console.warn('Could not load the blow test.', error));
}
let particleFireActive = false;
let breathControls: BreathControls | null = null;
let breathLoading = false;
const unsubscribeGiftStatus = gifts.onChange(status => {
  particleFireActive = status.activeId === 'particle-fire';
  if (!particleFireActive || status.phase === 'exiting') {
    breathControls?.dispose();
    breathControls = null;
  } else if (!f0Mode && !breathControls && !breathLoading) {
    breathLoading = true;
    void import('./gifts/particle-fire/breath-controls.ts').then(({ BreathControls }) => {
      const host = root.querySelector<HTMLElement>('[data-viewport="host"] [data-gift-mode]');
      if (!disposed && particleFireActive && gifts.snapshot().phase !== 'exiting' && host) {
        breathControls = new BreathControls(host);
      }
    }).catch(error => console.warn('Could not load microphone controls.', error))
      .finally(() => { breathLoading = false; });
  }
  ui.setGiftStatus(status);
  stageDirty = true;
});
function showSceneLandmarks(): boolean {
  return ui.landmarks.checked && !particleFireActive;
}

function drawGift(timestampMs: number, perception: PerceptionResult): void {
  if (!renderer || !gifts.needsFrame) return;
  const breath = breathControls?.sample;
  gifts.frame(timestampMs, {...(breath ? {breath} : {}), perception, stage: perception.stage, canvas: renderer.canvas,
    context: renderer.drawingContext, get obstacles() { return ui.getObstacles(perception.stage); }});
}
const unsubscribeViewport = ui.onViewportChange(() => { stageDirty = true; });
function prepare(): VisionPreload {
  if (!preparation || preparation.state === 'error' || preparation.state === 'disposed') preparation = preloadVisionResources();
  return preparation;
}
function afterPresentation(action: () => void): void {
  const id = requestAnimationFrame(() => { deferredTracking.delete(id); action(); });
  deferredTracking.add(id);
}

function setState(next: AppState, message = ''): void {
  state = next;
  blowTest?.setRunning(next === 'running');
  ui.setState(next, message);
}

function pauseLoop(): void {
  gifts.pause();
  blowTest?.pause();
  breathControls?.pause();
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
}

function stop(): void {
  void gifts.stop();
  blowTest?.stop();
  breathControls?.dispose();
  breathControls = null;
  measurement?.finish('canceled');
  pending?.abort();
  pending = null;
  pauseLoop();
  for (const id of deferredTracking) cancelAnimationFrame(id);
  deferredTracking.clear();
  const activeStream = stream;
  const activeVision = vision;
  stream = null;
  vision = null;
  lastVideoTime = -1;
  lastFrameAt = null; latestPerception = null; stageDirty = true;
  for (const cleanup of [() => stopCamera(video, activeStream), () => activeVision?.close(),
    () => renderer?.clear(), () => presenter?.clear(), ...huds.map((hud) => () => hud.reset())]) {
    try { cleanup(); } catch (error) { console.warn('Preview cleanup failed.', error); }
  }
}

function fail(error: unknown): void {
  measurement?.finish('failed');
  stop();
  setState('error', error instanceof Error ? error.message : 'The preview could not be displayed. Try again.');
}

function tick(timestampMs: number): void {
  animationFrame = null;
  if (document.hidden || state !== 'running') return;
  try {
    lastFrameAt ??= timestampMs;
    let painted = false;
    // Detect once on the full original video, then share that result downstream.
    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 &&
      Number.isFinite(video.currentTime) && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      lastFrameAt = timestampMs;
      if (renderer && presenter) {
        const stage = calculateStage({ width: video.videoWidth, height: video.videoHeight }, ui.getViewportSize());
        const perception = vision ? vision.detect(video, timestampMs, stage) : waitingPerception(video, timestampMs, measurement ?? undefined, faceError, stage);
        latestPerception = perception; stageDirty = false;
        const crop = renderer.draw(video, ui.getViewportSize(), perception, showSceneLandmarks());
        drawGift(timestampMs, perception);
        blowTest?.draw(renderer.drawingContext, perception);
        presenter.present(renderer.canvas); painted = true;
        if (!firstPresented) {
          firstPresented = true;
          gifts.setReady(true);
          if (!debugGiftTriggered) {
            debugGiftTriggered = true;
            const giftId = new URLSearchParams(window.location.search).get('gift');
            if (giftId) {
              if (giftRegistry.get(giftId)) giftEvents.receive(giftId, 'debug');
              else console.warn(`Unknown debug gift: ${giftId}`);
            }
          }
          measurement?.mark('cameraVisible');
          measurement?.logReport();
          const attempt = pending, currentMeasurement = measurement, assets = prepare();
          afterPresentation(() => {
            if (!attempt || attempt.signal.aborted) return;
            void createVisionPipeline(attempt.signal, message => {
              if (!attempt.signal.aborted) ui.setProgress(message);
            }, currentMeasurement ?? undefined, assets).then(pipeline => {
              if (attempt.signal.aborted) { pipeline.close(); return; }
              vision = pipeline;
            }).catch(error => {
              if (!attempt.signal.aborted) {
                faceError = error instanceof Error ? error.message : 'Face tracking could not load. Stop the camera and try again.';
                currentMeasurement?.finish('failed');
              }
            });
          });
        }
        if (vision && !handsRequested) {
          handsRequested = true;
          const pipeline = vision, attempt = pending;
          afterPresentation(() => {
            if (!attempt || attempt.signal.aborted) return;
            void pipeline.loadHands(attempt.signal, message => {
              if (!attempt.signal.aborted) ui.setProgress(message);
            }).catch(error => { if (!attempt.signal.aborted) console.warn('Hand tracking unavailable.', error); });
          });
        }
        ui.setTracking(perception);
        for (const hud of huds) hud.update(perception, crop, ui.debug.checked);
      }
    }
    // Reproject the last result on resize even when the video has no new frame.
    // This never invokes models or adds another FPS sample.
    if (!painted && (stageDirty || gifts.needsFrame || blowTest?.needsFrame) && latestPerception && renderer && presenter) {
      const stage = calculateStage(latestPerception.sourceSize, ui.getViewportSize());
      latestPerception = { ...latestPerception, stage };
      const crop = renderer.draw(video, stage, latestPerception, showSceneLandmarks());
      drawGift(timestampMs, latestPerception);
      blowTest?.draw(renderer.drawingContext, latestPerception);
      presenter.present(renderer.canvas);
      for (const hud of huds) hud.update(latestPerception, crop, ui.debug.checked);
      stageDirty = false;
    }
    if (ui.debug.checked) for (const hud of huds) hud.updateGifts(timestampMs);
    if (timestampMs - lastFrameAt >= FRAME_STALL_TIMEOUT_MS) throw new CameraError('stalled');
    animationFrame = requestAnimationFrame(tick);
  } catch (error) { fail(error); }
}

function resumeLoop(): void {
  if (animationFrame === null && state === 'running' && !document.hidden) {
    gifts.resume();
    animationFrame = requestAnimationFrame(tick);
  }
}

async function start(): Promise<void> {
  if (state === 'loading' || state === 'running' || state === 'paused') return;
  measurement = new StartupMeasurement();
  firstPresented = false; debugGiftTriggered = false;
  const currentMeasurement = measurement;
  faceError = null; handsRequested = false;
  prepare();
  const attempt = new AbortController();
  pending = attempt;
  setState('loading');
  try {
    const opened = await startCamera(video, attempt.signal);
    if (attempt.signal.aborted) { stopCamera(video, opened); return; }
    stream = opened;
    currentMeasurement.mark('cameraReady');
    for (const track of stream.getVideoTracks()) {
      track.addEventListener('ended', () => {
        if (stream === opened) fail(new CameraError('interrupted'));
      }, { once: true });
    }
    // Present raw camera frames first. Model initialization starts after that paint.
    renderer ??= new SceneRenderer();
    presenter ??= new ViewPresenter(ui.views);
    lastVideoTime = -1;
    setState(document.hidden ? 'paused' : 'running');
    resumeLoop();
  } catch (error) {
    if (!attempt.signal.aborted) fail(error instanceof CameraError || error instanceof VisionError ? error :
      new Error('The preview could not start. Reload this page or try another browser.'));
  }
}

ui.start.addEventListener('click', () => { void start(); });
ui.stop.addEventListener('click', () => {
  stop();
  setState('idle');
  ui.start.focus();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    pauseLoop();
    for (const hud of huds) hud.pause();
    lastFrameAt = null;
    if (state === 'running') setState('paused');
    return;
  }
  if (state === 'paused' && stream) {
    const activeStream = stream;
    void video.play().then(() => {
      if (stream !== activeStream || document.hidden || state !== 'paused') return;
      blowTest?.pause();
      setState('running');
      resumeLoop();
    }).catch((error: unknown) => {
      if (stream === activeStream) fail(toCameraError(error));
    });
  }
});

video.addEventListener('error', () => { if (stream) fail(new CameraError('interrupted')); });

// Also covers back/forward cache: return to an explicit Start action.
window.addEventListener('pagehide', () => { stop(); preparation?.dispose(); preparation = null; setState('idle'); });
if (import.meta.hot) import.meta.hot.dispose(() => { disposed = true; stop(); blowTest?.dispose(); void gifts.dispose(); unsubscribeGiftStatus(); unsubscribeViewport(); preparation?.dispose(); for (const hud of huds) hud.dispose(); ui.dispose(); });
const availabilityError = getCameraAvailabilityError();
if (availabilityError) setState('error', availabilityError.message);
else prepare();
