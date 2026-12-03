import { PLACEHOLDER_GIFTS } from './config.ts';
import { events } from './events.ts';
import type { PerceptionResult } from './vision.ts';
import type { CanvasView } from './views.ts';

export type AppState = 'idle' | 'loading' | 'running' | 'paused' | 'error';

const giftIcon = `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10h16v10H4zM3 6h18v4H3zM12 6v14"/><path d="M12 6H8a2 2 0 1 1 2-2l2 2Zm0 0h4a2 2 0 1 0-2-2l-2 2Z"/></svg>`;
const cameraIcon = `<svg class="camera-symbol" aria-hidden="true" width="42" height="42" viewBox="0 0 48 48" fill="none"><rect x="7" y="13" width="34" height="25" rx="5" stroke="currentColor" stroke-width="1.5"/><path d="M16 13l3-5h10l3 5" stroke="currentColor" stroke-width="1.5"/><circle cx="24" cy="25" r="7" stroke="currentColor" stroke-width="1.5"/></svg>`;

function giftButtons(source: 'audience' | 'mobile'): string {
  return PLACEHOLDER_GIFTS.map((gift) => `<button type="button" class="gift-item" data-gift-id="${gift.id}" data-gift-source="${source}" aria-label="Send ${gift.name}"><span class="gift-symbol" aria-hidden="true">${gift.symbol}</span><span>${gift.name}</span></button>`).join('');
}

function viewMarkup(role: 'audience' | 'host'): string {
  const host = role === 'host';
  return `<figure class="view-card ${role}-view" aria-label="${host ? 'Host' : 'Audience'} view">
    <div class="view-heading"><h2>${host ? 'Host' : 'Audience'} view</h2><span>${host ? 'Mirrored' : 'Original'}</span></div>
    <div class="phone-frame"><div class="portrait">
      <canvas id="${role}-view" aria-label="${host ? 'Mirrored host' : 'Non-mirrored audience'} camera preview" hidden></canvas>
      <div class="preview-placeholder" data-placeholder>${cameraIcon}<p data-placeholder-title>Your preview appears here</p><span data-placeholder-detail>Ready when you are.</span></div>
      <div class="room-top"><div class="room-profile"><span class="avatar" aria-hidden="true">AR</span><div><strong>Studio host</strong><span>Live preview</span></div></div><span class="room-badge">DEMO</span></div>
      ${host ? `<div class="gift-notice"><span class="gift-notice-icon">${giftIcon}</span><div><strong>Gift notifications</strong><span>Gift alerts will appear here.</span></div></div>
        <div class="mobile-room-ui"><div class="room-comments"><span class="comments-label">Comments · placeholder</span><p><strong>Alex</strong> Hello, everyone 👋</p><p><strong>Sam</strong> Ready for the live!</p><p><strong>Jamie</strong> Looking good.</p></div><button type="button" id="open-gifts" class="gift-trigger" aria-label="Open gifts" aria-haspopup="dialog" aria-controls="gift-dialog">${giftIcon}<span>Gift</span></button></div>` :
        `<div class="audience-gift-bar"><span>Placeholder gifts</span><div class="gift-items">${giftButtons('audience')}</div></div>`}
      <section class="hud" data-hud aria-label="${host ? 'Host' : 'Audience'} tracking debug panel" hidden></section>
      <div class="paused-message" data-paused hidden>Preview paused</div>
      <p class="face-message" data-face-message role="status" hidden>No face detected. Look toward the camera.</p>
    </div></div>
    <figcaption><span class="session-status" data-session-status role="status">Camera off</span><span data-tracking-backend>Tracking off</span></figcaption>
  </figure>`;
}

export function createCameraLayout(root: HTMLElement) {
  const mobile = window.matchMedia('(max-width: 900px)');
  root.innerHTML = `
    <header class="page-header"><a class="wordmark" href="/" aria-label="AR Live home">AR<span class="brand-divider"></span>Live</a><span class="header-note">Live interaction demo</span></header>
    <section class="workspace" aria-labelledby="page-title">
      <aside class="setup">
        <div class="intro"><p class="section-label">Live preview</p><h1 id="page-title"><span class="desktop-copy">One scene.<br>Two views.</span><span class="mobile-copy">Your live preview.</span></h1><p class="description"><span class="desktop-copy">Compare the audience output with your mirrored host view.</span><span class="mobile-copy">Start your camera to enter the demo room.</span></p></div>
        <div class="actions"><button class="button button-primary" id="start" type="button">Start camera <span aria-hidden="true">↗</span></button><button class="button button-secondary" id="stop" type="button" hidden>Stop camera</button><p class="permission-note">Camera access is required.<br>No microphone access is requested.</p></div>
        <p class="loading-copy" id="loading-progress" role="status" hidden>Waiting for your camera…</p>
        <details class="preview-tools" id="preview-tools" hidden><summary>Preview controls</summary><div class="tracking-controls"><label><input type="checkbox" id="landmarks" checked> Show landmarks</label><label><input type="checkbox" id="debug"> Debug panel</label></div></details>
        <p class="notice" id="error" role="alert" hidden></p>
        <p class="desktop-hint desktop-copy">Both views share one rendered scene.<br>Gift buttons are placeholders.</p>
      </aside>
      <div class="view-grid">${viewMarkup('audience')}${viewMarkup('host')}</div>
    </section>
    <footer class="page-footer">AR Live Demo<span>9:16 portrait · Camera only</span></footer>
    <dialog class="gift-dialog" id="gift-dialog" aria-labelledby="gift-dialog-title"><section class="gift-sheet"><div class="sheet-handle" aria-hidden="true"></div><div class="sheet-heading"><h2 id="gift-dialog-title">Gifts</h2><button class="close-gifts" id="close-gifts" type="button" aria-label="Close gifts">×</button></div><p>Choose a placeholder gift.</p><div class="gift-items">${giftButtons('mobile')}</div></section></dialog>`;

  function element<T extends HTMLElement>(selector: string): T {
    const found = root.querySelector<T>(selector);
    if (!found) throw new Error(`Missing interface element: ${selector}`);
    return found;
  }
  const start = element<HTMLButtonElement>('#start');
  const stop = element<HTMLButtonElement>('#stop');
  const landmarks = element<HTMLInputElement>('#landmarks');
  const debug = element<HTMLInputElement>('#debug');
  const tools = element<HTMLDetailsElement>('#preview-tools');
  const error = element('#error');
  const loading = element('#loading-progress');
  const audience = element<HTMLCanvasElement>('#audience-view');
  const host = element<HTMLCanvasElement>('#host-view');
  const hudContainers = [...root.querySelectorAll<HTMLElement>('[data-hud]')];
  const dialog = element<HTMLDialogElement>('#gift-dialog');
  const openGifts = element<HTMLButtonElement>('#open-gifts');
  const closeGifts = element<HTMLButtonElement>('#close-gifts');
  let active = false;

  const setAllText = (selector: string, value: string): void => {
    for (const node of root.querySelectorAll<HTMLElement>(selector)) {
      if (node.textContent !== value) node.textContent = value;
    }
  };
  const setAllHidden = (selector: string, value: boolean): void => {
    for (const node of root.querySelectorAll<HTMLElement>(selector)) node.hidden = value;
  };
  const updateHudVisibility = (): void => {
    for (const container of hudContainers) container.hidden = !active || !debug.checked;
  };
  const closePanel = (): void => { if (dialog.open) dialog.close(); };
  const mediaChanged = (): void => {
    tools.open = !mobile.matches;
    if (!mobile.matches) closePanel();
  };
  mediaChanged();
  mobile.addEventListener('change', mediaChanged);
  debug.addEventListener('change', updateHudVisibility);
  openGifts.addEventListener('click', () => { if (!dialog.open) dialog.showModal(); });
  closeGifts.addEventListener('click', closePanel);
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closePanel();
  });

  const giftClicked = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button[data-gift-id]');
    if (!button || !root.contains(button)) return;
    const gift = PLACEHOLDER_GIFTS.find((item) => item.id === button.dataset.giftId);
    const source = button.dataset.giftSource;
    if (!gift || (source !== 'audience' && source !== 'mobile')) return;
    console.log('Gift received:', gift.name);
    events.emit('gift:received', { id: gift.id, name: gift.name, source, receivedAt: Date.now() });
  };
  root.addEventListener('click', giftClicked);

  function setProgress(message: string): void {
    setAllText('[data-placeholder-title]', message);
    setAllText('[data-placeholder-detail]', 'Keep this page open.');
    setAllText('[data-session-status]', 'Loading');
    loading.textContent = message;
  }

  function setTracking(frame: PerceptionResult): void {
    setAllHidden('[data-face-message]', !active || frame.hasFace);
    setAllText('[data-tracking-backend]', `Face ${frame.delegates.face} · Hand ${frame.delegates.hand}`);
  }

  function setState(state: AppState, message = ''): void {
    root.dataset.state = state;
    active = state === 'running' || state === 'paused';
    start.hidden = active;
    start.disabled = state === 'loading';
    start.innerHTML = state === 'loading' ? 'Starting…' : `${state === 'error' ? 'Try again' : 'Start camera'} <span aria-hidden="true">↗</span>`;
    stop.hidden = !active && state !== 'loading';
    stop.textContent = state === 'loading' ? 'Cancel' : 'Stop camera';
    audience.hidden = host.hidden = !active;
    tools.hidden = !active;
    loading.hidden = state !== 'loading';
    if (state === 'loading') loading.textContent = 'Waiting for your camera…';
    setAllHidden('[data-placeholder]', active);
    setAllHidden('[data-paused]', state !== 'paused');
    setAllHidden('[data-face-message]', true);
    updateHudVisibility();
    if (!active) { setAllText('[data-tracking-backend]', 'Tracking off'); closePanel(); }
    setAllText('[data-session-status]', ({ idle: 'Camera off', loading: 'Connecting', running: 'Camera on', paused: 'Paused', error: 'Preview unavailable' } as const)[state]);
    setAllText('[data-placeholder-title]', state === 'loading' ? 'Waiting for your camera' : state === 'error' ? 'Let’s reconnect' : 'Your preview appears here');
    setAllText('[data-placeholder-detail]', state === 'loading' ? 'Allow access in your browser.' : state === 'error' ? 'Check the message and try again.' : 'Ready when you are.');
    error.textContent = message;
    error.hidden = state !== 'error';
  }

  const views: CanvasView[] = [{ canvas: audience, mirrored: false, enabled: () => !mobile.matches }, { canvas: host, mirrored: true }];
  setState('idle');
  return { start, stop, views, hudContainers, landmarks, debug, setState, setProgress, setTracking,
    dispose(): void { closePanel(); root.removeEventListener('click', giftClicked); mobile.removeEventListener('change', mediaChanged); } };
}
