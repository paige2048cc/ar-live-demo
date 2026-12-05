import type { GiftRegistry } from './registry.ts';
import type { GiftParameters } from './parameters.ts';
import type { GiftScheduler } from './scheduler.ts';
import { debugText, type DebugLanguage } from '../debug-language.ts';

export interface GiftDebugServices { registry: GiftRegistry; parameters: GiftParameters; scheduler: GiftScheduler }

const giftId = 'fisheye';
const primary = ['pokeMagnification', 'pokeMagnificationGrowth', 'pokeFarPalm', 'pokeNearPalm', 'pokeRadius', 'pokeRadiusGrowth', 'pokeCenterOffset'];
const readings = [
  'Fingertip center magnification (× vs. no press)', 'Mouth center magnification (×)',
  'Mouth area mean magnification (×)', 'Audience likes', 'Live fisheye strength', 'Press mean curvature', 'Press buckling', 'Pointing hands', 'Held pokes', 'Held poke strength', 'Poke release times (s)',
  'Like boost progress (%)', 'Frame rate (FPS)', 'Height field resolution', 'Render scale (%)',
  'Height field update (ms)', 'Shader GPU time (ms)',
  'Open mouth bulge', 'Left eye bulge', 'Right eye bulge', 'Lip bulge', 'Angry face shrink',
];

function parameterSection(id: string): string {
  if (id.startsWith('like')) return 'Audience likes';
  if (id.startsWith('poke')) return 'Hand press';
  if (/^(jaw|eye|pucker|angry|expression)/.test(id)) return 'Facial expressions';
  if (/^(wave|testPress)/.test(id)) return 'Surface waves';
  return 'Mirror appearance';
}

export class GiftDebugPanel {
  private readonly status = document.createElement('p');
  private readonly diagnostics = document.createElement('dl');
  private readonly otherDiagnostics = document.createElement('dl');
  private readonly labels: { node: HTMLElement; text: string }[] = [];
  private readonly controls: ((values: ReturnType<GiftParameters['get']>) => void)[] = [];
  private readonly testPress = document.createElement('button');
  private readonly unsubscribe: () => void;
  private lastUpdate = -Infinity;
  private language: DebugLanguage = 'en';
  private readonly services: GiftDebugServices;

  constructor(container: HTMLElement, services: GiftDebugServices) {
    this.services = services;
    this.status.className = 'gift-debug-status';
    const live = document.createElement('section');
    live.className = 'debug-card debug-readings';
    const heading = document.createElement('h3');
    this.label(heading, 'Live readings');
    const more = document.createElement('details');
    const summary = document.createElement('summary');
    this.label(summary, 'More readings');
    more.append(summary, this.otherDiagnostics);
    live.append(heading, this.status, this.diagnostics, more);
    container.append(live);
    const gift = services.registry.get(giftId);
    const parameters = gift?.parameters ?? [];
    for (const section of ['Hand press', 'Audience likes', 'Facial expressions', 'Mirror appearance', 'Surface waves']) {
      const group = document.createElement('fieldset');
      group.className = 'debug-card';
      const title = document.createElement('legend');
      this.label(title, section);
      group.append(title);
      const matching = parameters.filter(parameter => parameterSection(parameter.id) === section);
      const order = (id: string) => primary.includes(id) ? primary.indexOf(id) : primary.length;
      matching.sort((a, b) => order(a.id) - order(b.id));
      for (const parameter of matching) {
        const row = document.createElement('label');
        row.className = parameter.kind === 'boolean' ? 'debug-toggle' : 'debug-slider';
        const name = document.createElement('span');
        this.label(name, parameter.label);
        const control = document.createElement('input');
        control.name = parameter.id;
        const output = document.createElement('output');
        if (parameter.kind === 'number') {
          control.type = 'range';
          control.min = String(parameter.min);
          control.max = String(parameter.max);
          control.step = String(parameter.step);
          row.append(name, output, control);
        } else if (parameter.kind === 'boolean') {
          control.type = 'checkbox';
          row.append(control, name);
        } else continue;
        control.setAttribute('aria-labelledby', name.id = `debug-${parameter.id}-label`);
        this.controls.push(values => {
          const value = values[parameter.id];
          if (parameter.kind === 'boolean') control.checked = Boolean(value);
          else if (parameter.kind === 'number') {
            control.value = String(value);
            output.value = String(value);
            const position = (Number(value) - parameter.min) / (parameter.max - parameter.min);
            control.style.setProperty('--slider-position', `${position * 100}%`);
          }
        });
        control.addEventListener('input', () => {
          services.parameters.set(giftId, parameter.id, parameter.kind === 'boolean' ? control.checked : Number(control.value));
        });
        group.append(row);
      }
      if (section === 'Surface waves' && gift?.debugActionLabel) {
        this.testPress.type = 'button';
        this.testPress.className = 'debug-button';
        this.label(this.testPress, gift.debugActionLabel);
        this.testPress.addEventListener('click', () => services.scheduler.runDebugAction(giftId));
        group.append(this.testPress);
      }
      container.append(group);
    }
    const sync = () => {
      const values = services.parameters.get(giftId);
      for (const update of this.controls) update(values);
    };
    sync();
    const unsubscribeParameters = services.parameters.onChange(sync);
    const unsubscribeStatus = services.scheduler.onChange(() => {
      this.lastUpdate = -Infinity;
      this.update(performance.now());
    });
    this.unsubscribe = () => { unsubscribeParameters(); unsubscribeStatus(); };
  }

  private label(node: HTMLElement, text: string): void {
    this.labels.push({ node, text });
    node.textContent = debugText(text, this.language);
  }

  setLanguage(language: DebugLanguage): void {
    this.language = language;
    for (const { node, text } of this.labels) node.textContent = debugText(text, language);
    this.lastUpdate = -Infinity;
    this.update(performance.now());
  }

  update(now: number): void {
    if (now - this.lastUpdate < 100) return;
    this.lastUpdate = now;
    const state = this.services.scheduler.snapshot();
    const showing = state.activeId === giftId;
    this.testPress.disabled = !showing || state.phase !== 'active';
    this.status.textContent = showing
      ? `${debugText(state.phase, this.language)} · ${(state.remainingMs / 1000).toFixed(1)} ${this.language === 'en' ? 's' : '秒'}`
      : debugText('Send Fisheye Mirror to see live readings.', this.language);
    if (state.error && (showing || state.activeId === null)) this.status.textContent += ` · ${state.error}`;
    this.diagnostics.replaceChildren();
    this.otherDiagnostics.replaceChildren();
    readings.forEach((name, i) => {
      const term = document.createElement('dt'), value = document.createElement('dd');
      term.textContent = debugText(name, this.language);
      value.textContent = String(showing ? state.diagnostics[name] ?? '—' : '—');
      (i < 3 ? this.diagnostics : this.otherDiagnostics).append(term, value);
    });
  }

  dispose(): void { this.unsubscribe(); }
}
