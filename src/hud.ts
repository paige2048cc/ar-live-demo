import { debugText, localizeDebugMarkup, type DebugLanguage } from './debug-language.ts';
import { GiftDebugPanel, type GiftDebugServices } from './gifts/debug-panel.ts';
import type { PerceptionResult } from './vision.ts';
import type { CropRegion } from './crop.ts';
import { ResultsControls } from './results-controls.ts';
import { cacheSummary } from './results.ts';
import { createDownloadMode } from './download-mode.ts';
import { STARTUP_STAGES, STARTUP_MILESTONES, type StartupSnapshot } from './metrics.ts';

const expressionLabels = ['jawOpen', 'mouthSmile', 'eyeBlinkLeft', 'eyeBlinkRight', 'browInnerUp', 'mouthPucker'] as const;
type ExpressionName = typeof expressionLabels[number];

/** No cached values: losing the face clears every expression immediately. */
export function readExpressions(frame: PerceptionResult): Record<ExpressionName, number> | null {
  const coefficients = frame.faceBlendshapes[0];
  if (!frame.hasFace || !coefficients) return null;
  return {
    jawOpen: coefficients.jawOpen ?? 0,
    mouthSmile: ((coefficients.mouthSmileLeft ?? 0) + (coefficients.mouthSmileRight ?? 0)) / 2,
    eyeBlinkLeft: coefficients.eyeBlinkLeft ?? 0,
    eyeBlinkRight: coefficients.eyeBlinkRight ?? 0,
    browInnerUp: coefficients.browInnerUp ?? 0,
    mouthPucker: coefficients.mouthPucker ?? 0,
  };
}

/** Processed video frames in the trailing (now - 1000, now] interval. */
export class FrameRateWindow {
  private timestamps: number[] = [];
  private started: number | null = null;
  private last: number | null = null;
  private value: number | null = null;

  sample(timestampMs: number): number | null {
    if (!Number.isFinite(timestampMs)) throw new RangeError('FPS timestamp must be finite.');
    if (this.last !== null && timestampMs <= this.last) return this.value;
    this.started ??= timestampMs;
    this.last = timestampMs;
    this.timestamps.push(timestampMs);
    while (this.timestamps.length && this.timestamps[0]! <= timestampMs - 1000) this.timestamps.shift();
    const elapsed = timestampMs - this.started;
    this.value = elapsed === 0 ? null : elapsed < 1000 ?
      (this.timestamps.length - 1) * 1000 / elapsed : this.timestamps.length;
    return this.value;
  }

  reset(): void {
    this.timestamps = [];
    this.started = this.last = this.value = null;
  }
}

const statLabels = [
  ['fps', 'FPS · last 1s'], ['faceTime', 'Face time'], ['handTime', 'Hand time'],
  ['faceCount', 'Faces'], ['handCount', 'Hands'], ['camera', 'Camera'], ['crop', 'Crop'], ['viewport', 'Viewport'], ['stage', 'Stage · CSS px'], ['cropOrigin', 'Crop origin · source px'],
] as const;
type StatName = typeof statLabels[number][0];

export class DebugHud {
  private static nextId = 0;
  private readonly stats: Record<StatName, HTMLElement>;
  private readonly delegate: HTMLElement;
  private readonly handedness: HTMLElement;
  private readonly startupFields: Map<string, HTMLElement>;
  private readonly fields: { name: ExpressionName; value: HTMLElement; meter: HTMLMeterElement }[];
  private readonly fps = new FrameRateWindow();
  private lastUpdate = -Infinity;
  private lastCounts = '';
  private readonly results: ResultsControls;
  private latest: { frame: PerceptionResult; crop: CropRegion; fps: number | null; expressions: Readonly<Record<string, number>> | null } | null = null;

  private language: DebugLanguage = 'en';
  private t = (text: string) => debugText(text, this.language);
  private readonly gifts: GiftDebugPanel | null;

  constructor(container: HTMLElement, giftServices?: GiftDebugServices) {
    const camera = giftServices ? container.querySelector<HTMLElement>('[data-debug-camera]') : null;
    camera?.remove();
    const prefix = `hud-${DebugHud.nextId++}`;
    container.innerHTML = `
      <div class="hud-heading"><h2>Tracking diagnostics</h2><span data-stat="delegate">—</span></div>
      <div class="results-controls"><button type="button" data-copy-results>Copy results</button><span data-copy-status role="status" aria-live="polite"></span></div>
      <p class="measurement-mode" data-measurement-mode>${createDownloadMode().cold ? 'Cold download mode ON (?cold=1)' : 'Normal download mode'}</p>
      <details class="report-device-details"><summary>Device details</summary><label>Device model<input type="text" data-report-device autocomplete="off"></label><label>OS and version<input type="text" data-report-os autocomplete="off"></label><label>Browser and version<input type="text" data-report-browser autocomplete="off"></label><p>Browser-reported values may be reduced. Enter your exact model and versions if needed.</p></details>
      <dl class="hud-summary">${statLabels.map(([name, label]) =>
        `<div><dt>${label}</dt><dd data-stat="${name}">—</dd></div>`).join('')}</dl>
      <p class="handedness"><span>Handedness</span> <output data-stat="handedness">—</output></p>
      <p class="hand-legend"><span class="left-hand-key">Left</span><span class="right-hand-key">Right</span><span>Your hands, before mirroring.</span></p>
      <div class="expression-list">${expressionLabels.map((name) => `
        <div class="expression-row"><label for="${prefix}-expression-${name}">${name === 'mouthSmile' ? 'mouthSmile (avg)' : name}</label><output data-expression="${name}">—</output><meter id="${prefix}-expression-${name}" min="0" max="1" value="0"></meter></div>
      `).join('')}</div>
      <section class="startup-diagnostics" aria-label="Startup timings"><h3>Startup timings</h3><p data-startup="status">Waiting for a run</p>
        <dl>${Object.entries(STARTUP_STAGES).map(([key, label]) => `<div><dt>${label}</dt><dd data-startup="${key}">—</dd></div>`).join('')}</dl>
        <h3>Startup milestones</h3><dl><div><dt>Page first contentful paint</dt><dd data-startup="pagePaint">—</dd></div>${Object.entries(STARTUP_MILESTONES).map(([key, label]) => `<div><dt>${label}</dt><dd data-startup="${key}">—</dd></div>`).join('')}</dl>
        <p data-startup="cache">Resource transfer data unavailable</p><p class="startup-note">Use DevTools Disable cache before reloading. This page cannot verify that setting. Cold mode simulates fresh downloads only; browser compilation caches are not cleared. Initialization includes runtime loading; stages overlap.</p>
      </section>`;
    function element<T extends HTMLElement>(selector: string): T {
      const found = container.querySelector<T>(selector);
      if (!found) throw new Error(`Missing debug field: ${selector}`);
      return found;
    }
    this.stats = Object.fromEntries(statLabels.map(([name]) => [name,
      element(`[data-stat="${name}"]`)])) as Record<StatName, HTMLElement>;
    this.delegate = element('[data-stat="delegate"]');
    this.handedness = element('[data-stat="handedness"]');
    this.startupFields = new Map(['status', 'pagePaint', 'cache', ...Object.keys(STARTUP_STAGES), ...Object.keys(STARTUP_MILESTONES)].map(key => [key, element(`[data-startup="${key}"]`)]));
    this.results = new ResultsControls(container, () => this.latest ? { ...this.latest,
      viewport: { width: window.innerWidth, height: window.innerHeight } } : null, this.t);
    this.gifts = null;
    if (giftServices) {
      const basic = document.createElement('details');
      basic.className = 'debug-card debug-basic';
      const summary = document.createElement('summary');
      summary.textContent = 'Basic diagnostics';
      basic.append(summary, ...Array.from(container.childNodes));
      const translateBasic = localizeDebugMarkup(basic);
      const translateCamera = camera && localizeDebugMarkup(camera);

      const header = document.createElement('header');
      header.className = 'debug-header';
      const title = document.createElement('h2');
      title.id = 'debug-sidebar-title';
      const gift = giftServices.registry.get('fisheye');
      const name = gift?.name ?? 'Fisheye Mirror';
      if (gift) {
        const icon = document.createElement('img');
        icon.className = 'debug-gift-icon';
        icon.src = gift.icon;
        icon.alt = '';
        header.append(icon);
      }
      const language = document.createElement('button');
      language.type = 'button';
      language.className = 'debug-button debug-language';
      const english = document.createElement('span'), chinese = document.createElement('span');
      english.textContent = 'EN'; chinese.textContent = 'CN';
      language.append(english, document.createTextNode(' / '), chinese);
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'debug-button debug-close';
      close.append(document.createElement('span'));
      close.firstElementChild?.setAttribute('aria-hidden', 'true');
      close.addEventListener('click', () => container.dispatchEvent(new Event('debug-panel:close', { bubbles: true })));
      header.append(title, language, close);
      const sections = document.createElement('div');
      sections.className = 'debug-sections';
      this.gifts = new GiftDebugPanel(sections, giftServices);
      sections.append(basic);
      container.append(header);
      if (camera) container.append(camera);
      container.append(sections);
      const syncLanguage = () => {
        title.textContent = this.t(name);
        container.lang = this.language;
        english.classList.toggle('is-current', this.language === 'en');
        chinese.classList.toggle('is-current', this.language === 'zh-CN');
        language.setAttribute('aria-label', this.language === 'en' ? '切换为中文' : 'Switch to English');
        close.setAttribute('aria-label', this.t('Close debug panel'));
        translateBasic(this.language);
        translateCamera?.(this.language);
        container.dispatchEvent(new CustomEvent('debug-panel:language', { detail: this.language, bubbles: true }));
        this.gifts?.setLanguage(this.language);
        this.lastUpdate = -Infinity;
        if (this.latest) this.update(this.latest.frame, this.latest.crop);
      };
      language.addEventListener('click', () => {
        this.language = this.language === 'en' ? 'zh-CN' : 'en';
        syncLanguage();
      });
      syncLanguage();
    }
    this.fields = expressionLabels.map((name) => ({ name,
      value: element(`[data-expression="${name}"]`), meter: element<HTMLMeterElement>(`#${prefix}-expression-${name}`),
    }));
  }

  update(frame: PerceptionResult, crop: CropRegion, visible = true): void {
    // Count every processed frame even when the panel is hidden; never count rAF-only ticks.
    const fps = this.fps.sample(frame.timestampMs);
    this.latest = { frame, crop, fps, expressions: readExpressions(frame) };
    if (!visible) return;
    const dimension = (value: number): string => Number.isInteger(value) ? String(value) : value.toFixed(1);
    this.stats.viewport.textContent = `${window.innerWidth} × ${window.innerHeight}`;
    this.stats.stage.textContent = frame.stage ? `${dimension(frame.stage.width)} × ${dimension(frame.stage.height)}` : '—';
    this.stats.cropOrigin.textContent = `x ${dimension(crop.x)} · y ${dimension(crop.y)}`;
    this.stats.crop.textContent = `${dimension(crop.width)} × ${dimension(crop.height)}`;
    const counts = `${frame.faceCount}:${frame.handCount}`;
    if (frame.timestampMs - this.lastUpdate < 100 && this.lastCounts === counts) return;
    this.lastUpdate = frame.timestampMs;
    if (frame.startup) this.updateStartup(frame.startup);
    this.lastCounts = counts;
    this.delegate.textContent = `${this.t('Face')} ${frame.delegates.face ?? this.t('Loading')} · ${this.t('Hand')} ${frame.delegates.hand ?? this.t('Not ready')}`;
    this.stats.fps.textContent = fps === null ? '—' : fps.toFixed(1);
    this.stats.faceTime.textContent = frame.timings.faceMs === null ? '—' : `${frame.timings.faceMs.toFixed(1)} ms`;
    this.stats.handTime.textContent = frame.timings.handMs === null ? '—' : `${frame.timings.handMs.toFixed(1)} ms`;
    this.stats.faceCount.textContent = String(frame.faceCount);
    this.stats.handCount.textContent = String(frame.handCount);
    this.stats.camera.textContent = `${frame.sourceSize.width} × ${frame.sourceSize.height}`;
    this.stats.crop.textContent = `${dimension(crop.width)} × ${dimension(crop.height)}`;
    this.handedness.textContent = frame.hands.length ? frame.hands.map((hand) =>
      `${this.t(hand.handedness)} (${hand.confidence.toFixed(2)})`).join(' · ') : this.t('None');
    const expressions = readExpressions(frame);
    for (const { name, value, meter } of this.fields) {
      value.textContent = expressions ? expressions[name].toFixed(3) : '—';
      meter.value = expressions?.[name] ?? 0;
    }
  }

  private updateStartup(snapshot: StartupSnapshot): void {
    const write = (key: string, value: string): void => {
      const node = this.startupFields.get(key);
      if (node && node.textContent !== value) node.textContent = value;
    };
    const duration = (value: number | undefined | null): string => value == null ? '—' : `${value.toFixed(1)} ms`;
    for (const key of Object.keys(STARTUP_STAGES) as (keyof typeof STARTUP_STAGES)[]) write(key, duration(snapshot.stages[key]?.durationMs));
    for (const key of Object.keys(STARTUP_MILESTONES) as (keyof typeof STARTUP_MILESTONES)[]) write(key, duration(snapshot.milestones[key]));
    write('status', `${this.t('Run')} ${snapshot.startedAt} · ${this.t(snapshot.status)}`);
    write('pagePaint', duration(snapshot.firstContentfulPaintMs));
    write('cache', `${this.t('Cache hit')} · ${cacheSummary(snapshot)} · ${snapshot.runtimeRequests.length} ${this.t('resource requests')}`);
  }

  pause(): void {
    this.fps.reset();
    this.lastUpdate = -Infinity;
    this.stats.fps.textContent = '—';
  }

  updateGifts(now: number): void { this.gifts?.update(now); }

  dispose(): void { this.results.dispose(); this.gifts?.dispose(); }

  reset(): void {
    this.pause();
    this.lastCounts = '';
    this.latest = null; this.results.reset();
    for (const element of Object.values(this.stats)) element.textContent = '—';
    this.delegate.textContent = this.handedness.textContent = '—';
    for (const node of this.startupFields.values()) node.textContent = '—';
    for (const { value, meter } of this.fields) { value.textContent = '—'; meter.value = 0; }
  }
}
