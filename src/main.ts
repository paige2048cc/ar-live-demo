import './style.css';
import { CameraError, startCamera, stopCamera, toCameraError } from './camera.ts';
import { createCameraLayout, type AppState } from './layout.ts';
import { SceneRenderer } from './render.ts';
import { ViewPresenter } from './views.ts';

const root = document.querySelector<HTMLElement>('#app');
if (!root) throw new Error('Application container is missing.');
const ui = createCameraLayout(root);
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
let animationFrame: number | null = null;
let lastVideoTime = -1;

function setState(next: AppState, message = ''): void {
  state = next;
  ui.setState(next, message);
}

function pauseLoop(): void {
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
}

function stop(): void {
  pending?.abort();
  pending = null;
  pauseLoop();
  stopCamera(video, stream);
  stream = null;
  lastVideoTime = -1;
  renderer?.clear();
  presenter?.clear();
}

function fail(error: unknown): void {
  stop();
  setState('error', error instanceof Error ? error.message : 'The preview could not be displayed. Try again.');
}

function tick(): void {
  animationFrame = null;
  if (document.hidden || state !== 'running') return;
  try {
    // One scene per decoded frame. M2 adds detection here, using the full video.
    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 &&
      video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      if (renderer && presenter) {
        renderer.draw(video);
        presenter.present(renderer.canvas);
      }
    }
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
  const attempt = new AbortController();
  pending = attempt;
  setState('loading');
  try {
    const opened = await startCamera(video, attempt.signal);
    if (attempt.signal.aborted) { stopCamera(video, opened); return; }
    stream = opened;
    renderer ??= new SceneRenderer();
    presenter ??= new ViewPresenter([{ canvas: ui.canvas, mirrored: true }]);
    for (const track of stream.getVideoTracks()) {
      track.addEventListener('ended', () => {
        if (stream === opened) fail(new CameraError('interrupted'));
      }, { once: true });
    }
    lastVideoTime = -1;
    pending = null;
    setState(document.hidden ? 'paused' : 'running');
    resumeLoop();
  } catch (error) {
    if (!attempt.signal.aborted) fail(toCameraError(error));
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

// Also covers back/forward cache: return to an explicit Start action.
window.addEventListener('pagehide', () => { stop(); setState('idle'); });
if (import.meta.hot) import.meta.hot.dispose(stop);
