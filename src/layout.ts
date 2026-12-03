import { DESKTOP_PHONE_ASPECT_RATIO, PLACEHOLDER_GIFTS } from './config.ts';
import { events } from './events.ts';
import type { Size } from './crop.ts';
import type { PerceptionResult } from './vision.ts';
import type { CanvasView } from './views.ts';

export type AppState = 'idle' | 'loading' | 'running' | 'paused' | 'error';
const paths: Record<string, string> = {
  home: '<path d="m3 10 9-7 9 7v10H3z"/><path d="M9 20v-7h6v7"/>',
  friends: '<circle cx="9" cy="8" r="3"/><path d="M2 21v-3a7 7 0 0 1 14 0v3M17 5a3 3 0 0 1 0 6M18 14a6 6 0 0 1 4 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chat: '<path d="M4 4h16v13H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  profile: '<circle cx="12" cy="7" r="4"/><path d="M3 22v-3a9 9 0 0 1 18 0v3z"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
  gift: '<path d="M4 10h16v11H4zM3 6h18v4H3zM12 6v15"/><path d="M12 6H8a2 2 0 1 1 2-2l2 2Zm0 0h4a2 2 0 1 0-2-2l-2 2Z"/>',
  close: '<path d="m5 5 14 14M19 5 5 19"/>',
  share: '<path d="m13 3 9 8-9 8v-5C7 14 4 17 2 21 2 11 6 7 13 7z"/>',
  heart: '<path d="M12 21 3 12C-3 5 7-1 12 6c5-7 15-1 9 6z"/>',
  live: '<rect x="3" y="5" width="18" height="15" rx="3"/><path d="m8 2 4 3 4-3M8 10v5M12 10v5M16 10v5"/>',
  settings: '<circle cx="12" cy="12" r="4"/><path d="M9 3h6l1 3 3 1 2 5-2 5-3 1-1 3H9l-1-3-3-1-2-5 2-5 3-1z"/>',
};
function icon(name: string): string {
  return `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] ?? ''}</svg>`;
}
function gifts(source: 'audience' | 'mobile'): string {
  return PLACEHOLDER_GIFTS.map(gift => `<button type="button" class="gift-item" data-gift-id="${gift.id}" data-gift-source="${source}" aria-label="Send ${gift.name}"><span class="gift-art" aria-hidden="true">${gift.symbol}</span><span>${gift.name}</span><span class="gift-price"><i aria-hidden="true">♪</i> Demo</span></button>`).join('');
}
function feedMarkup(): string {
  return `<div class="feed-entry">
    <nav class="feed-tabs" aria-label="Feed navigation placeholders"><span class="live-mark">${icon('live')}</span><span>Community</span><span>Local</span><span>Following</span><strong>For You</strong><span class="feed-search">${icon('search')}</span></nav>
    <div class="feed-bottom"><button type="button" class="watch-entry" data-enter disabled><span class="live-bars" aria-hidden="true">▂▆▃</span> Tap to watch LIVE</button>
      <div class="summary-card"><div><span>◉ &nbsp;Summary</span><span aria-hidden="true">×</span></div><p>The creator shares how viewers help them stay positive. Comment where you're from.</p></div>
      <nav class="bottom-nav" aria-label="Main navigation placeholders"><span class="nav-current">${icon('home')}Home</span><span>${icon('friends')}Friends</span><span class="create-post">${icon('plus')}</span><span>${icon('chat')}Inbox</span><span>${icon('profile')}Profile</span></nav>
    </div></div>`;
}
function viewMarkup(role: 'audience' | 'host'): string {
  const host = role === 'host';
  return `<figure class="view-card ${role}-view" aria-label="${host ? 'Host' : 'Audience'} view">
    <div class="view-heading"><h2>${host ? 'Host' : 'Audience'} view</h2><span>${host ? 'Mirrored' : 'Original'}</span></div>
    <div class="phone-frame"><div class="portrait" data-viewport="${role}">
      <canvas id="${role}-view" aria-label="${host ? 'Mirrored host' : 'Non-mirrored audience'} camera preview" hidden></canvas>
      <div class="preview-placeholder" data-placeholder><span class="preview-monogram">LIVE</span><p data-placeholder-title>Your camera preview</p><span data-placeholder-detail>Start your camera to preview the room.</span></div>
      <div class="phone-status" aria-hidden="true"><strong>9:41</strong><span>●●● &nbsp;⌁ &nbsp; ▰</span></div>
      ${feedMarkup()}
      ${host ? `<div class="host-prep"><div class="prep-top"><span>Camera preview</span><span>Only you can see this</span></div><div class="prep-bottom"><h3>Ready to go LIVE?</h3><p>Check your framing before entering.</p><button type="button" class="go-live" data-enter disabled>Go LIVE</button></div></div>` : ''}
      <div class="live-room">
        <div class="room-top"><div class="room-profile"><span class="avatar" aria-hidden="true">AR</span><div><strong>AR Studio</strong><span>♥ 62.9K</span></div><span class="follow-placeholder">+ Follow</span></div><div class="room-audience"><span class="mini-avatars" aria-hidden="true">◉◉</span><span>34</span></div><button type="button" class="icon-button room-close" data-leave aria-label="Leave live room">${icon('close')}</button></div>
        <div class="room-badges"><span>🧡 Popular LIVE</span><span>💎 &nbsp;0/1</span><span>Heart to Heart 👑</span></div>
        ${host ? `<div class="gift-notice"><span>${icon('gift')}</span><div><strong>Gift notifications</strong><span>Gift alerts will appear here.</span></div></div>` : ''}
        <div class="room-comments"><p class="comment-intro">Welcome to the LIVE room.</p><p><strong>Alex</strong> Hello, everyone 👋</p><p><strong>Sam</strong> Ready for the live!</p><p><strong>Jamie</strong> Looking good.</p></div>
        <div class="room-bottom"><span class="comment-placeholder">Say something nice…</span><span class="room-decoration">${icon('heart')}</span><button type="button" class="gift-trigger" data-open-gifts="${host ? 'mobile' : 'audience'}" aria-label="Open ${host ? 'host' : 'audience'} gifts" aria-haspopup="dialog" aria-controls="gift-dialog">${icon('gift')}<span>Gift</span></button><span class="room-decoration">${icon('share')}</span></div>
        ${host ? '' : `<div class="audience-gift-bar">${gifts('audience')}</div>`}
      </div>
      <section class="hud" data-hud aria-label="${host ? 'Host' : 'Audience'} tracking debug panel" hidden></section>
      <div class="paused-message" data-paused hidden>Preview paused</div><p class="face-message" data-face-message role="status" hidden>No face detected. Look toward the camera.</p>
    </div></div><figcaption><span data-session-status role="status">Camera off</span><span data-tracking-backend>Tracking off</span></figcaption>
  </figure>`;
}

export function createCameraLayout(root: HTMLElement, onRoomEntered?: (enteredAt: number) => void) {
  const mobile = window.matchMedia('(max-width: 900px), (hover: none) and (pointer: coarse)');
  root.style.setProperty('--phone-ratio', String(DESKTOP_PHONE_ASPECT_RATIO));
  root.innerHTML = `<header class="page-header"><a class="wordmark" href="/" aria-label="AR Live home"><span class="brand-note" aria-hidden="true">♪</span> AR Live<span class="demo-tag">DEMO</span></a><span class="header-note">Live interaction studio</span></header>
    <section class="workspace" aria-labelledby="page-title"><aside class="setup"><div class="intro"><p class="section-label">CAMERA STUDIO</p><h1 id="page-title">Your next<br> LIVE starts here.</h1><p class="description">Preview your camera, then step into the room.</p></div>
      <div class="actions"><button class="button button-primary" id="start" type="button">Start camera</button><button class="button button-secondary" id="stop" type="button" hidden>Stop camera</button><p class="permission-note">Camera only. No microphone.<br>Your video stays in this browser.</p></div>
      <p class="loading-copy" id="loading-progress" role="status" hidden>Waiting for your camera…</p>
      <details class="preview-tools" id="preview-tools" hidden><summary aria-label="Preview controls">${icon('settings')}<span>Preview controls</span></summary><div class="tracking-controls"><label><input type="checkbox" id="landmarks" checked> Show landmarks</label><label><input type="checkbox" id="debug"> Debug panel</label></div></details><p class="notice" id="error" role="alert" hidden></p>
      <p class="desktop-hint">One camera. One rendered scene.<br>Two views, in perfect sync.</p></aside><div class="view-grid">${viewMarkup('audience')}${viewMarkup('host')}</div></section>
    <div class="rotate-message" role="status" hidden>Please rotate to portrait</div><footer class="page-footer"><span>AR Live Demo</span><span>Container cover · Camera only</span></footer>
    <dialog class="gift-dialog" id="gift-dialog" aria-labelledby="gift-dialog-title"><section class="gift-sheet"><header class="gift-rewards"><span class="reward-avatar" aria-hidden="true">AR</span><strong>Level and rewards</strong><span>Send a Gift to activate your rewards</span><button type="button" class="icon-button" id="close-gifts" aria-label="Close gifts">${icon('close')}</button></header><h2 class="sr-only" id="gift-dialog-title">Gifts</h2><div class="gift-grid">${gifts('mobile')}</div><p class="gift-disclaimer">Demo gifts · No purchase required</p><footer class="gift-footer"><span class="gift-tab-active">Gifts <small>◆</small></span><span>Songs</span><span>Interactive</span><span class="recharge-placeholder">🪙 Recharge ›</span></footer></section></dialog>`;
  function element<T extends HTMLElement>(selector: string): T {
    const node = root.querySelector<T>(selector);
    if (!node) throw new Error(`Missing interface element: ${selector}`);
    return node;
  }
  const start = element<HTMLButtonElement>('#start'), stop = element<HTMLButtonElement>('#stop');
  const landmarks = element<HTMLInputElement>('#landmarks'), debug = element<HTMLInputElement>('#debug');
  const tools = element<HTMLDetailsElement>('#preview-tools'), error = element('#error'), loading = element('#loading-progress');
  const audience = element<HTMLCanvasElement>('#audience-view'), host = element<HTMLCanvasElement>('#host-view');
  const hostViewport = element('[data-viewport="host"]'), audienceViewport = element('[data-viewport="audience"]');
  const hudContainers = [...root.querySelectorAll<HTMLElement>('[data-hud]')];
  const dialog = element<HTMLDialogElement>('#gift-dialog');
  let active = false, entered = false, giftSource: 'audience' | 'mobile' = 'mobile';
  const setAllText = (selector: string, value: string): void => {
    for (const node of root.querySelectorAll<HTMLElement>(selector)) if (node.textContent !== value) node.textContent = value;
  };
  const setAllHidden = (selector: string, hidden: boolean): void => {
    for (const node of root.querySelectorAll<HTMLElement>(selector)) node.hidden = hidden;
  };
  const updateHudVisibility = (): void => { for (const node of hudContainers) node.hidden = !active || !debug.checked; };
  const closePanel = (): void => { if (dialog.open) dialog.close(); };
  const setEntered = (value: boolean): void => {
    const enteredAt = performance.now();
    const entering = value && !entered;
    entered = value; root.dataset.room = value ? 'live' : 'preview'; closePanel();
    if (entering) onRoomEntered?.(enteredAt);
  };
  function positionPanel(): void {
    const bounds = (mobile.matches ? hostViewport : audienceViewport).getBoundingClientRect();
    root.style.setProperty('--sheet-left', `${bounds.left}px`);
    root.style.setProperty('--sheet-width', `${bounds.width}px`);
    root.style.setProperty('--sheet-bottom', `${Math.max(0, window.innerHeight - bounds.bottom)}px`);
    root.style.setProperty('--sheet-max-height', `${bounds.height * .57}px`);
  }
  const viewportListeners = new Set<() => void>();
  const rotateMessage = element('.rotate-message');
  const viewportChanged = (): void => {
    rotateMessage.hidden = !mobile.matches || window.innerWidth <= window.innerHeight;
    if (!rotateMessage.hidden) closePanel();
    positionPanel();
    for (const listener of viewportListeners) listener();
  };
  const observer = new ResizeObserver(viewportChanged);
  observer.observe(hostViewport);
  const mediaChanged = (): void => { tools.open = !mobile.matches; closePanel(); viewportChanged(); };
  mediaChanged(); mobile.addEventListener('change', mediaChanged);
  window.addEventListener('resize', viewportChanged);
  window.addEventListener('orientationchange', viewportChanged);
  window.visualViewport?.addEventListener('resize', viewportChanged);
  debug.addEventListener('change', updateHudVisibility);
  element('#close-gifts').addEventListener('click', closePanel);
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const b = dialog.getBoundingClientRect();
    if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) closePanel();
  });
  const clicked = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('button');
    if (!button || !root.contains(button)) return;
    if (button.hasAttribute('data-enter') && active) setEntered(true);
    if (button.hasAttribute('data-leave')) setEntered(false);
    if (button.hasAttribute('data-open-gifts') && entered) {
      giftSource = button.dataset.openGifts === 'audience' ? 'audience' : 'mobile';
      positionPanel(); if (!dialog.open) dialog.showModal();
    }
    const gift = PLACEHOLDER_GIFTS.find(item => item.id === button.dataset.giftId);
    if (gift) {
      const source = button.closest('dialog') ? giftSource : 'audience';
      console.log('Gift received:', gift.name);
      events.emit('gift:received', { id: gift.id, name: gift.name, source, receivedAt: Date.now() });
    }
  };
  root.addEventListener('click', clicked);
  function setProgress(message: string): void { setAllText('[data-placeholder-title]', message); if (!active) setAllText('[data-session-status]', 'Loading'); loading.textContent = message; }
  function setTracking(frame: PerceptionResult): void {
    setAllHidden('[data-face-message]', !active || frame.hasFace || frame.delegates.face === null);
    setAllText('[data-tracking-backend]', `Face ${frame.delegates.face ?? frame.tracking.face} · Hand ${frame.delegates.hand ?? frame.tracking.hand}`);
    if (active) { error.textContent = frame.tracking.error ?? ''; error.hidden = !frame.tracking.error; }
  }
  function setState(state: AppState, message = ''): void {
    root.dataset.state = state; active = state === 'running' || state === 'paused';
    start.hidden = active; start.disabled = state === 'loading';
    start.textContent = state === 'loading' ? 'Starting…' : state === 'error' ? 'Try again' : 'Start camera';
    stop.hidden = !active && state !== 'loading'; stop.textContent = state === 'loading' ? 'Cancel' : 'Stop camera';
    audience.hidden = host.hidden = !active; tools.hidden = !active; loading.hidden = state !== 'loading';
    if (state === 'loading') loading.textContent = 'Waiting for your camera…';
    for (const button of root.querySelectorAll<HTMLButtonElement>('[data-enter]')) button.disabled = !active;
    setAllHidden('[data-placeholder]', active); setAllHidden('[data-paused]', state !== 'paused'); setAllHidden('[data-face-message]', true); updateHudVisibility();
    if (!active) { setEntered(false); setAllText('[data-tracking-backend]', 'Tracking off'); }
    setAllText('[data-session-status]', ({ idle: 'Camera off', loading: 'Connecting', running: 'Camera on', paused: 'Paused', error: 'Preview unavailable' } as const)[state]);
    setAllText('[data-placeholder-title]', state === 'error' ? 'Let’s reconnect' : 'Your camera preview');
    error.textContent = message; error.hidden = state !== 'error';
  }
  function getViewportSize(): Size {
    const bounds = hostViewport.getBoundingClientRect();
    return { width: Math.max(1, bounds.width), height: Math.max(1, bounds.height) };
  }
  const views: CanvasView[] = [{ canvas: audience, mirrored: false, enabled: () => !mobile.matches }, { canvas: host, mirrored: true }];
  setState('idle');
  return { start, stop, views, hudContainers, landmarks, debug, getViewportSize, onViewportChange(listener: () => void): () => void { viewportListeners.add(listener); return () => viewportListeners.delete(listener); }, setState, setProgress, setTracking,
    dispose(): void { closePanel(); root.removeEventListener('click', clicked); mobile.removeEventListener('change', mediaChanged); window.removeEventListener('resize', viewportChanged); window.removeEventListener('orientationchange', viewportChanged); window.visualViewport?.removeEventListener('resize', viewportChanged); observer.disconnect(); viewportListeners.clear(); } };
}
