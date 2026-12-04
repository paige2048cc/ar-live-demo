import type { GiftRegistry } from './registry.ts';
import type { GiftParameters } from './parameters.ts';
import type { GiftScheduler } from './scheduler.ts';
export interface GiftDebugServices { registry: GiftRegistry; parameters: GiftParameters; scheduler: GiftScheduler }
/** DOM only. Parameter groups are supplied by gifts, never hard-coded here. */
export class GiftDebugPanel {
  private readonly status = document.createElement('p');
  private readonly diagnostics = document.createElement('dl');
  private readonly controls: (() => void)[] = [];
  private readonly unsubscribe: () => void;
  private lastUpdate = -Infinity;
  private readonly services: GiftDebugServices;
  constructor(container: HTMLElement, services: GiftDebugServices) {
    this.services = services;
    const heading = document.createElement('h3'); heading.textContent = 'Gift modes';
    container.append(heading, this.status, this.diagnostics);
    for (const gift of services.registry.list()) {
      if (!gift.parameters?.length) continue;
      const group = document.createElement('fieldset'), legend = document.createElement('legend');
      legend.textContent = gift.name; group.append(legend);
      for (const parameter of gift.parameters) {
        const label = document.createElement('label'), title = document.createElement('span'); title.textContent = parameter.label;
        const control = parameter.kind === 'select' ? document.createElement('select') : document.createElement('input');
        if (control instanceof HTMLSelectElement && parameter.kind === 'select') {
          for (const value of parameter.options) { const option = document.createElement('option'); option.value = option.textContent = value; control.append(option); }
        } else if (control instanceof HTMLInputElement) {
          control.type = parameter.kind === 'boolean' ? 'checkbox' : 'number';
          if (parameter.kind === 'number') { control.min = String(parameter.min); control.max = String(parameter.max); control.step = String(parameter.step); }
        }
        const sync = (): void => {
          const value = services.parameters.get(gift.id)[parameter.id];
          if (control instanceof HTMLInputElement && parameter.kind === 'boolean') control.checked = Boolean(value);
          else control.value = String(value);
        };
        sync(); this.controls.push(sync);
        control.addEventListener('change', () => {
          const value = parameter.kind === 'boolean' && control instanceof HTMLInputElement ? control.checked :
            parameter.kind === 'number' ? Number(control.value) : control.value;
          try { services.parameters.set(gift.id, parameter.id, value); control.setCustomValidity(''); }
          catch { control.setCustomValidity('Choose a value in the allowed range.'); control.reportValidity(); sync(); }
        });
        label.append(title, control); group.append(label);
      }
      container.append(group);
    }
    this.unsubscribe = services.parameters.onChange(() => { for (const sync of this.controls) sync(); });
    this.update(0);
  }
  update(now: number): void {
    if (now - this.lastUpdate < 100) return;
    this.lastUpdate = now;
    const state = this.services.scheduler.snapshot();
    const name = state.activeId ? this.services.registry.get(state.activeId)?.name ?? state.activeId : 'None';
    this.status.textContent = `${name} · ${state.phase} · ${(state.remainingMs/1000).toFixed(1)}s · ${state.waiting} waiting${state.error ? ` · ${state.error}` : ''}`;
    this.diagnostics.replaceChildren();
    for (const [key, value] of Object.entries(state.diagnostics)) {
      const term = document.createElement('dt'), description = document.createElement('dd');
      term.textContent = key; description.textContent = String(value ?? '—'); this.diagnostics.append(term, description);
    }
  }
  dispose(): void { this.unsubscribe(); }
}
