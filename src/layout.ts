import type { PerceptionResult } from './vision.ts';

export type AppState = 'idle' | 'loading' | 'running' | 'paused' | 'error';

export function createCameraLayout(root: HTMLElement) {
  root.innerHTML = `
    <header class="page-header">
      <a class="wordmark" href="/" aria-label="AR Live home">AR<span class="brand-divider"></span>Live</a>
      <span class="header-note">Browser demo</span>
    </header>
    <section class="workspace" aria-labelledby="page-title">
      <div class="setup">
        <p class="section-label">Camera setup</p>
        <h1 id="page-title">Find your<br> frame.</h1>
        <p class="description">Start your camera to see face and hand landmarks with expression tracking in a mirrored portrait preview.</p>
        <div class="actions">
          <button class="button button-primary" id="start" type="button">Start camera <span aria-hidden="true">↗</span></button>
          <button class="button button-secondary" id="stop" type="button" hidden>Stop camera</button>
          <p class="permission-note">Camera access is required.<br>No microphone access is requested.</p>
        </div>
        <div class="tracking-controls" id="tracking-controls" hidden>
          <label><input type="checkbox" id="landmarks" checked> Show landmarks</label>
          <label><input type="checkbox" id="debug" checked> Debug panel</label>
        </div>
        <section class="hud" id="hud" aria-label="Tracking debug panel" hidden></section>
        <p class="notice" id="error" role="alert" hidden></p>
      </div>
      <figure class="preview">
        <div class="preview-bar"><span>Host preview</span><span class="session-status" id="session-status" role="status">Camera off</span></div>
        <div class="portrait">
          <canvas id="host-view" aria-label="Mirrored camera preview" hidden></canvas>
          <div class="preview-placeholder" id="placeholder">
            <svg class="camera-symbol" aria-hidden="true" width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="7" y="13" width="34" height="25" rx="5" stroke="currentColor" stroke-width="1.5"/><path d="M16 13l3-5h10l3 5" stroke="currentColor" stroke-width="1.5"/><circle cx="24" cy="25" r="7" stroke="currentColor" stroke-width="1.5"/></svg>
            <p id="placeholder-title">Your preview appears here</p>
            <span id="placeholder-detail">Ready when you are.</span>
          </div>
          <div class="paused-message" id="paused-message" hidden>Preview paused</div>
          <p class="face-message" id="face-message" role="status" hidden>No face detected. Look toward the camera.</p>
        </div>
        <figcaption><span>9:16 · Mirrored</span><span id="tracking-backend">Tracking off</span></figcaption>
      </figure>
    </section>
    <footer class="page-footer">AR Live Demo <span>Face &amp; hand tracking</span></footer>
  `;

  function element<T extends HTMLElement>(selector: string): T {
    const found = root.querySelector<T>(selector);
    if (!found) throw new Error(`Missing interface element: ${selector}`);
    return found;
  }
  const start = element<HTMLButtonElement>('#start');
  const stop = element<HTMLButtonElement>('#stop');
  const canvas = element<HTMLCanvasElement>('#host-view');
  const error = element('#error');
  const status = element('#session-status');
  const placeholder = element('#placeholder');
  const placeholderTitle = element('#placeholder-title');
  const placeholderDetail = element('#placeholder-detail');
  const pausedMessage = element('#paused-message');
  const controls = element('#tracking-controls');
  const landmarks = element<HTMLInputElement>('#landmarks');
  const debug = element<HTMLInputElement>('#debug');
  const hud = element('#hud');
  const faceMessage = element('#face-message');
  const backend = element('#tracking-backend');
  let active = false;
  debug.addEventListener('change', () => { hud.hidden = !active || !debug.checked; });

  function setProgress(message: string): void {
    placeholderTitle.textContent = message;
    placeholderDetail.textContent = 'Keep this page open.';
    status.textContent = 'Loading';
  }

  function setTracking(frame: PerceptionResult): void {
    faceMessage.hidden = !active || frame.hasFace;
    const label = `Face ${frame.delegates.face} · Hand ${frame.delegates.hand}`;
    if (backend.textContent !== label) backend.textContent = label;
  }

  function setState(state: AppState, message = ''): void {
    root.dataset.state = state;
    active = state === 'running' || state === 'paused';
    start.hidden = active;
    start.disabled = state === 'loading';
    start.innerHTML = state === 'loading' ? 'Starting…' :
      `${state === 'error' ? 'Try again' : 'Start camera'} <span aria-hidden="true">↗</span>`;
    stop.hidden = !active && state !== 'loading';
    stop.textContent = state === 'loading' ? 'Cancel' : 'Stop camera';
    canvas.hidden = !active;
    placeholder.hidden = active;
    pausedMessage.hidden = state !== 'paused';
    controls.hidden = !active;
    hud.hidden = !active || !debug.checked;
    faceMessage.hidden = true;
    if (!active) backend.textContent = 'Tracking off';
    status.textContent = ({ idle: 'Camera off', loading: 'Connecting', running: 'Camera on',
      paused: 'Paused', error: 'Preview unavailable' } as const)[state];
    placeholderTitle.textContent = state === 'loading' ? 'Waiting for your camera' :
      state === 'error' ? 'Let’s reconnect' : 'Your preview appears here';
    placeholderDetail.textContent = state === 'loading' ? 'Allow access in your browser.' :
      state === 'error' ? 'Check the message and try again.' : 'Ready when you are.';
    error.textContent = message;
    error.hidden = state !== 'error';
  }

  setState('idle');
  return { start, stop, canvas, landmarks, debug, hud, setState, setProgress, setTracking };
}
