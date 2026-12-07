import { floatLike, TapLikes } from './gifts/tap-likes.ts';
import { debugText, type DebugLanguage } from './debug-language.ts';
import { DESKTOP_PHONE_ASPECT_RATIO } from './config.ts';
import type { GiftEvents } from './events.ts';
import type { GiftRegistry } from './gifts/registry.ts';
import type { GiftStatus } from './gifts/scheduler.ts';
import { readObstacleRects, type ViewObstacles } from './shared/obstacles.ts';
import { howToPlayMarkup } from './xray-credits.ts';
import { icon, feedMarkup, roomMarkup, giftPanelMarkup, commentMarkup } from './room-ui.ts';
import type { Size } from './crop.ts';
import type { PerceptionResult } from './vision.ts';
import type { CanvasView } from './views.ts';

const GIFT_RECEIPT = { enterMs: 260, holdMs: 3600, exitMs: 240 };

export type AppState = 'idle' | 'loading' | 'running' | 'paused' | 'error';
function viewMarkup(): string {
  return `<figure class="view-card audience-view" aria-label="Audience view"><div class="view-heading"><h2>Audience view</h2><span>Original</span></div><div class="phone-frame"><div class="portrait" data-viewport="audience">
    <img class="stream-placeholder" src="/assets/media/feed-live-stream.png" alt="" data-placeholder>
    <video class="source-video" aria-hidden="true" tabindex="-1"></video>
    <canvas id="audience-view" aria-label="Audience camera preview" hidden></canvas>
    <div class="floating-likes" data-floating-likes aria-hidden="true"></div>
    <div class="stream-scrim" aria-hidden="true"></div><div class="phone-status" aria-hidden="true">${icon('room-mobile-status-bar')}</div>
    ${feedMarkup()}${roomMarkup()}
    <div class="paused-message" data-paused hidden>Preview paused</div><p class="face-message" data-face-message role="status" hidden>No face detected. Look toward the camera.</p>
  </div></div><figcaption><span data-session-status role="status">Camera off</span><span data-tracking-backend>Tracking off</span></figcaption></figure>`;
}
export function createCameraLayout(root: HTMLElement, onRoomEntered: ((enteredAt: number) => void) | undefined, registry: GiftRegistry, events: GiftEvents) {
  const mobile = window.matchMedia('(max-width: 900px), (hover: none) and (pointer: coarse)');
  root.style.setProperty('--phone-ratio', String(DESKTOP_PHONE_ASPECT_RATIO));
  root.innerHTML = `
    <header class="page-header">
      <a class="wordmark" href="/" aria-label="AR LIVE home">AR LIVE <span>DEMO</span></a>
      <button type="button" class="debug-menu" id="debug-menu" aria-label="Debug panel" aria-controls="debug-sidebar" aria-expanded="false">
        <span aria-hidden="true"></span>
      </button>
    </header>
    <main class="workspace" aria-label="LIVE preview">
      <div class="view-grid">${viewMarkup()}</div>
      <aside class="debug-sidebar" id="debug-sidebar" data-hud aria-labelledby="debug-sidebar-title" hidden>
        <section class="debug-camera" data-debug-camera aria-labelledby="debug-camera-title">
          <div class="debug-camera-row">
            <div><h3 id="debug-camera-title">Camera</h3><p id="debug-camera-status">Camera off</p></div>
            <button class="debug-camera-button" id="start" type="button">Start camera</button>
            <button class="debug-camera-button debug-camera-stop" id="stop" type="button" hidden>Stop camera</button>
          </div>
          <p id="loading-progress" role="status" hidden>Waiting for your camera…</p>
          <p class="notice" id="error" role="alert" hidden></p>
          <label class="debug-landmarks"><span>Show landmarks</span><input type="checkbox" role="switch" id="landmarks" checked></label>
        </section>
      </aside>
    </main>
    <div class="rotate-message" role="status" hidden>Please rotate to portrait</div>
    <footer class="page-footer"><span>AR LIVE Demo · Camera and tracking stay on your device</span>
      <button type="button" class="how-trigger" data-open-how aria-label="Help and credits"><span aria-hidden="true">ⓘ</span></button>
    </footer>
    ${giftPanelMarkup(registry.list())}${howToPlayMarkup()}`;
  function element<T extends HTMLElement>(selector: string): T {
    const node = root.querySelector<T>(selector);
    if (!node) throw new Error(`Missing interface element: ${selector}`);
    return node;
  }
  const start = element<HTMLButtonElement>('#start'), stop = element<HTMLButtonElement>('#stop');
  const landmarks = element<HTMLInputElement>('#landmarks');
  const debugMenu = element<HTMLButtonElement>('#debug-menu');
  const error = element('#error'), loading = element('#loading-progress');
  const cameraStatus = element('#debug-camera-status');
  const video = element<HTMLVideoElement>('.source-video');
  const audience = element<HTMLCanvasElement>('#audience-view');
  const audienceViewport = element('[data-viewport="audience"]');
  const hudContainers = [...root.querySelectorAll<HTMLElement>('[data-hud]')];
  const dialog = element<HTMLDialogElement>('#gift-dialog');
  const howDialog = element<HTMLDialogElement>('#how-dialog');
  const closeHow = (): void => { if (howDialog.open) howDialog.close(); };
  element('[data-close-how]').addEventListener('click', closeHow);
  howDialog.addEventListener('click', event => {
    if (event.target !== howDialog) return;
    const box = howDialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeHow();
  });
  let active = false, entered = false, selected: string | null = null;
  let debugOpen = false, debugLanguage: DebugLanguage = 'en', cameraState: AppState = 'idle';
  let roomLikes = 0;
  const taps = new TapLikes();
  const hearts = element('[data-floating-likes]');
  const likeCount = element('[data-room-likes]');
  const canLike = () => active && entered && !document.hidden;
  const sendLike = (point: { x: number; y: number }): void => {
    roomLikes++;
    likeCount.textContent = String(roomLikes);
    floatLike(hearts, point, roomLikes);
    events.like();
  };
  const onPictureTap = (event: MouseEvent): void => {
    if (!canLike() || event.button !== 0 || !(event.target instanceof Element) ||
        event.target.closest('button, input, a, label, select, textarea, summary') ||
        !audienceViewport.contains(event.target)) return;
    const point = { x: event.clientX, y: event.clientY };
    if (!taps.tap(point, event.timeStamp)) return;
    const bounds = audienceViewport.getBoundingClientRect();
    if (bounds.width > 0 && bounds.height > 0) {
      sendLike({ x: (point.x - bounds.left) / bounds.width, y: (point.y - bounds.top) / bounds.height });
    }
  };
  let commentIndex = 3;
  let noticeTimer: ReturnType<typeof window.setTimeout> | undefined;
  const setAllText = (selector: string, value: string): void => {
    for (const node of root.querySelectorAll<HTMLElement>(selector)) if (node.textContent !== value) node.textContent = value;
  };
  const setAllHidden = (selector: string, hidden: boolean): void => {
    for (const node of root.querySelectorAll<HTMLElement>(selector)) node.hidden = hidden;
  };
  const updateDebugPanel = (open: boolean): void => {
    debugOpen = open;
    root.dataset.debugOpen = String(open);
    debugMenu.setAttribute('aria-expanded', String(open));
    for (const node of hudContainers) node.hidden = !open;
  };
  const updateCameraControls = (): void => {
    const text = (value: string) => debugText(value, debugLanguage);
    start.textContent = text(cameraState === 'loading' ? 'Starting…' : cameraState === 'error' ? 'Try again' : 'Start camera');
    stop.textContent = text(cameraState === 'loading' ? 'Cancel' : 'Stop camera');
    cameraStatus.textContent = text(({ idle: 'Camera off', loading: 'Connecting', running: 'Camera on',
      paused: 'Paused', error: 'Preview unavailable' } as const)[cameraState]);
  };
  const closeDebugPanel = (): void => { updateDebugPanel(false); debugMenu.focus(); };
  debugMenu.addEventListener('click', () => {
    if (debugOpen) closeDebugPanel();
    else {
      updateDebugPanel(true);
      hudContainers[0]?.querySelector<HTMLButtonElement>('.debug-close')?.focus();
    }
  });
  const handleDebugLanguage = (event: Event): void => {
    debugLanguage = (event as CustomEvent<DebugLanguage>).detail;
    updateCameraControls();
  };
  root.addEventListener('debug-panel:language', handleDebugLanguage);
  root.addEventListener('debug-panel:close', closeDebugPanel);
  const handleDebugEscape = (event: KeyboardEvent): void => {
    if (debugOpen && event.key === 'Escape' && !dialog.open && !howDialog.open && !document.querySelector('.results-dialog[open]')) closeDebugPanel();
  };
  root.addEventListener('keydown', handleDebugEscape);
  const selectGift = (id: string | null): void => {
    selected = id;
    for (const tile of dialog.querySelectorAll<HTMLElement>('[data-tile]')) {
      const chosen = tile.dataset.tile === id;
      tile.classList.toggle('is-selected', chosen);
      tile.querySelector('[data-select-gift]')!.setAttribute('aria-pressed', String(chosen));
      tile.querySelector<HTMLElement>('.gift-name')!.hidden = chosen;
      tile.querySelector<HTMLElement>('[data-gift-price]')!.hidden = false;
      tile.querySelector<HTMLButtonElement>('[data-send-gift]')!.hidden = !chosen;
    }
  };
  const closePanel = (): void => { if (dialog.open) dialog.close(); };
  const setEntered = (value: boolean): void => {
    const enteredAt = performance.now(), entering = value && !entered;
    entered = value; root.dataset.room = value ? 'live' : 'preview'; closePanel();
    if (!value) { taps.reset(); hearts.replaceChildren(); }
    if (entering) onRoomEntered?.(enteredAt);
  };
  function positionPanel(): void {
    const bounds = audienceViewport.getBoundingClientRect();
    root.style.setProperty('--sheet-left', `${bounds.left}px`);
    root.style.setProperty('--sheet-width', `${bounds.width}px`);
    root.style.setProperty('--sheet-unit', `${bounds.width / 393}px`);
    root.style.setProperty('--sheet-bottom', `${Math.max(0, window.innerHeight - bounds.bottom)}px`);
    root.style.setProperty('--sheet-max-height', `${bounds.height * .68}px`);
  }
  function sizeNativeVideo(): void {
    if (!video.videoWidth || !video.videoHeight) return;
    const { width, height } = audienceViewport.getBoundingClientRect();
    if (!width || !height) return;
    // Size the video element itself to cover the stage. The first native frame
    // can then fill the viewport even before the browser applies object-fit.
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    video.style.width = `${video.videoWidth * scale}px`;
    video.style.height = `${video.videoHeight * scale}px`;
  }
  const nativeVideoResized = (): void => {
    if (audienceViewport.hasAttribute('data-native-preview')) sizeNativeVideo();
  };
  video.addEventListener('resize', nativeVideoResized);
  const viewportListeners = new Set<() => void>();
  const rotateMessage = element('.rotate-message');
  const viewportChanged = (): void => {
    rotateMessage.hidden = !mobile.matches || window.innerWidth <= window.innerHeight;
    if (!rotateMessage.hidden) { closePanel(); closeHow(); }
    positionPanel();
    nativeVideoResized();
    for (const listener of viewportListeners) listener();
  };
  const observer = new ResizeObserver(viewportChanged); observer.observe(audienceViewport);
  const mediaChanged = (): void => { closePanel(); viewportChanged(); };
  mediaChanged(); mobile.addEventListener('change', mediaChanged);
  window.addEventListener('resize', viewportChanged);
  window.addEventListener('orientationchange', viewportChanged);
  window.visualViewport?.addEventListener('resize', viewportChanged);
  element('#close-gifts').addEventListener('click', closePanel);
  dialog.addEventListener('close', () => { selectGift(null); root.dataset.gifts = 'closed'; });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const b = dialog.getBoundingClientRect();
    if (event.clientX < b.left || event.clientX > b.right || event.clientY < b.top || event.clientY > b.bottom) closePanel();
  });
  const notices = root.querySelectorAll<HTMLElement>('.gift-notice');
  const clearNotices = (): void => {
    window.clearTimeout(noticeTimer);
    for (const notice of notices) {
      notice.hidden = true;
      delete notice.dataset.motion;
    }
  };
  const unsubscribeGift = events.on('gift:received', gift => {
    window.clearTimeout(noticeTimer);
    const artwork = registry.get(gift.id)?.icon ?? '/assets/icons/room-icon-gift-filled.svg';
    for (const notice of notices) {
      notice.querySelector<HTMLImageElement>('[data-notice-icon]')!.src = artwork;
      notice.querySelector<HTMLElement>('[data-notice-text]')!.textContent = `Demo viewer sent ${gift.name} to mina.daily`;
      notice.style.setProperty('--receipt-enter', `${GIFT_RECEIPT.enterMs}ms`);
      notice.style.setProperty('--receipt-exit', `${GIFT_RECEIPT.exitMs}ms`);
      notice.hidden = false;
      notice.dataset.motion = 'enter';
      for (const animation of notice.getAnimations()) animation.currentTime = 0;
    }
    noticeTimer = window.setTimeout(() => {
      for (const notice of notices) notice.dataset.motion = 'exit';
      noticeTimer = window.setTimeout(clearNotices, GIFT_RECEIPT.exitMs);
    }, GIFT_RECEIPT.enterMs + GIFT_RECEIPT.holdMs);
  });
  const clicked = (event: MouseEvent): void => {
    if (!(event.target instanceof Element)) return;
    onPictureTap(event);
    const button = event.target.closest<HTMLButtonElement>('button');
    if (!button || !root.contains(button)) return;
    if (button.hasAttribute('data-open-how')) { positionPanel(); if (!howDialog.open) howDialog.showModal(); }
    if (button.hasAttribute('data-enter')) {
      setEntered(true);
      if (!active && !start.disabled) start.click();
    }
    if (button.hasAttribute('data-leave')) setEntered(false);
    if (button.hasAttribute('data-open-gifts')) {
      positionPanel(); selectGift(null); root.dataset.gifts = 'open'; if (!dialog.open) dialog.showModal();
    }
    if (canLike() && button.hasAttribute('data-like')) sendLike({ x: .90, y: .78 });
    if (button.dataset.selectGift) selectGift(button.dataset.selectGift);
    const gift = registry.get(button.dataset.sendGift ?? '');
    if (gift && gift.id === selected) {
      events.receive(gift.id, mobile.matches ? 'mobile' : 'audience');
      closePanel();
    }
  };
  root.addEventListener('click', clicked);
  // UI-only comment placeholders. Each view gets its own readable DOM layer.
  const commentsTimer = window.setInterval(() => {
    if (document.hidden || dialog.open) return;
    for (const list of root.querySelectorAll<HTMLElement>('[data-comments]')) {
      if (list.closest('.audience-view') && !entered) continue;
      const previous = new Map([...list.children].map(row => [row, row.getBoundingClientRect().top]));
      list.insertAdjacentHTML('beforeend', commentMarkup(commentIndex, true));
      while (list.children.length > 3) list.firstElementChild?.remove();
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        for (const row of list.children) {
          const top = previous.get(row);
          if (top === undefined) continue;
          const offset = top - row.getBoundingClientRect().top;
          row.animate([{ transform: `translateY(${offset}px)` }, { transform: 'translateY(0)' }], { duration: 220, easing: 'ease-out' });
        }
      }
    }
    commentIndex++;
  }, 6000);
  function setProgress(message: string): void { loading.textContent = message; }
  function setTracking(frame: PerceptionResult): void {
    setAllHidden('[data-face-message]', !active || frame.hasFace || frame.delegates.face === null);
    setAllText('[data-tracking-backend]', `Face ${frame.delegates.face ?? frame.tracking.face} · Hand ${frame.delegates.hand ?? frame.tracking.hand}`);
    if (active) { error.textContent = frame.tracking.error ?? ''; error.hidden = !frame.tracking.error; }
  }
  function setState(state: AppState, message = ''): void {
    cameraState = state; root.dataset.state = state; active = state === 'running' || state === 'paused';
    start.hidden = active; start.disabled = state === 'loading';
    stop.hidden = !active && state !== 'loading';
    updateCameraControls();
    audience.hidden = !active; loading.hidden = state !== 'loading';
    setAllHidden('[data-placeholder]', active); setAllHidden('[data-paused]', state !== 'paused'); setAllHidden('[data-face-message]', true);
    if (!active) { taps.reset(); hearts.replaceChildren(); clearNotices(); setAllText('[data-tracking-backend]', 'Tracking off'); }
    setAllText('[data-session-status]', ({ idle: 'Camera off', loading: 'Connecting', running: 'Camera on', paused: 'Paused', error: 'Preview unavailable' } as const)[state]);
    error.textContent = message; error.hidden = state !== 'error';
    if (state === 'error' && message && !debugOpen) updateDebugPanel(true);
  }
  function getViewportSize(): Size {
    const bounds = audienceViewport.getBoundingClientRect();
    return { width: Math.max(1, bounds.width), height: Math.max(1, bounds.height) };
  }
  const views: CanvasView[] = [{ canvas: audience, mirrored: false }];
  updateDebugPanel(!mobile.matches); setState('idle'); setEntered(false);
  return { start, stop, video, views, get fullscreenView() { return mobile.matches; },
    setNativePreview(visible: boolean): void {
      if (visible) sizeNativeVideo();
      audienceViewport.toggleAttribute('data-native-preview', visible);
    }, hudContainers, landmarks, debug: { get checked() { return debugOpen; } }, getViewportSize,
    setGiftStatus(status: GiftStatus): void {
      setAllText('[data-gift-prompt]', status.prompt);
      setAllText('[data-gift-queue]', status.waiting ? `${status.waiting} waiting` : '');
      setAllHidden('[data-gift-mode]', status.activeId === 'fisheye' || !status.activeId && status.waiting === 0);
    },
    getObstacles(stage: Size): readonly ViewObstacles[] {
      return [{ view: 'audience', mirrored: false, space: 'view',
        rects: readObstacleRects(audienceViewport, audienceViewport.querySelectorAll('[data-gift-obstacle]'), stage) }];
    },
    onViewportChange(listener: () => void): () => void { viewportListeners.add(listener); return () => viewportListeners.delete(listener); }, setState, setProgress, setTracking,
    dispose(): void { closePanel(); closeHow(); clearNotices(); unsubscribeGift(); window.clearInterval(commentsTimer); root.removeEventListener('click', clicked); root.removeEventListener('keydown', handleDebugEscape); root.removeEventListener('debug-panel:language', handleDebugLanguage); root.removeEventListener('debug-panel:close', closeDebugPanel); mobile.removeEventListener('change', mediaChanged); window.removeEventListener('resize', viewportChanged); window.removeEventListener('orientationchange', viewportChanged); window.visualViewport?.removeEventListener('resize', viewportChanged); observer.disconnect(); video.removeEventListener('resize', nativeVideoResized); viewportListeners.clear(); } };
}
