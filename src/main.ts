import './style.css';
import { CameraError, getCameraAvailabilityError, startCamera, stopCamera, toCameraError } from './camera.ts';
import { FRAME_STALL_TIMEOUT_MS } from './config.ts';
import { createCameraLayout, type AppState } from './layout.ts';
import { SceneRenderer } from './render.ts';
import { ViewPresenter } from './views.ts';
import { DebugHud } from './hud.ts';
import { StartupMeasurement } from './metrics.ts';
import { createVisionPipeline, VisionError, type VisionPipeline } from './vision.ts';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Application container is missing.');
let measurement: StartupMeasurement | null = null;
let firstPresented = false;
const ui = createCameraLayout(root, () => {
  const current = measurement;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    if (current && current === measurement) { current.mark('liveRoomVisible'); current.logReport(); }
  }));
});
const huds = ui.hudContainers.map((container) => new DebugHud(container));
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

function setState(next: AppState, message = ''): void {
  state = next;
  ui.setState(next, message);
}

function pauseLoop(): void {
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
}

function stop(): void {
  measurement?.finish('canceled');
  pending?.abort();
  pending = null;
  pauseLoop();
  const activeStream = stream;
  const activeVision = vision;
  stream = null;
  vision = null;
  lastVideoTime = -1;
  lastFrameAt = null;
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
    // Detect once on the full original video, then share that result downstream.
    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 &&
      Number.isFinite(video.currentTime) && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      lastFrameAt = timestampMs;
      if (renderer && presenter && vision) {
        const perception = vision.detect(video, timestampMs);
        const crop = renderer.draw(video, ui.getViewportSize(), perception, ui.landmarks.checked);
        presenter.present(renderer.canvas);
        if (!firstPresented) {
          firstPresented = true;
          measurement?.mark('cameraVisible');
          measurement?.logReport();
        }
        ui.setTracking(perception);
        for (const hud of huds) hud.update(perception, crop, ui.debug.checked);
      }
    }
    if (timestampMs - lastFrameAt >= FRAME_STALL_TIMEOUT_MS) throw new CameraError('stalled');
    animationFrame = requestAnimationFrame(tick);
  } catch (error) { fail(error); }
}

function resumeLoop(): void {
  if (animationFrame === null && state === 'running' && !document.hidden) {
    animationFrame = requestAnimationFrame(tick);
  }
}

async function start(): Promise<void> {
  if (state === 'loading' || state === 'running' || state === 'paused') return;
  measurement = new StartupMeasurement();
  firstPresented = false;
  const currentMeasurement = measurement;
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
    const initialized = await createVisionPipeline(attempt.signal, (message) => {
      if (!attempt.signal.aborted) ui.setProgress(message);
    }, currentMeasurement);
    if (attempt.signal.aborted) { initialized.close(); return; }
    vision = initialized;
    renderer ??= new SceneRenderer();
    presenter ??= new ViewPresenter(ui.views);
    lastVideoTime = -1;
    pending = null;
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
      setState('running');
      resumeLoop();
    }).catch((error: unknown) => {
      if (stream === activeStream) fail(toCameraError(error));
    });
  }
});

video.addEventListener('error', () => { if (stream) fail(new CameraError('interrupted')); });

// Also covers back/forward cache: return to an explicit Start action.
window.addEventListener('pagehide', () => { stop(); setState('idle'); });
if (import.meta.hot) import.meta.hot.dispose(() => { stop(); for (const hud of huds) hud.dispose(); ui.dispose(); });
const availabilityError = getCameraAvailabilityError();
if (availabilityError) setState('error', availabilityError.message);
