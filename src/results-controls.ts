import { formatResults, identifyEnvironment, type ReportInput } from './results.ts';

/** Calls writeText directly in the click gesture; all failure paths retain a manual copy route. */
export async function copyOrFallback(text: string, write: ((value: string) => Promise<void>) | undefined,
  fallback: (value: string) => void): Promise<boolean> {
  if (write) {
    try { await write(text); return true; } catch { /* Safari permission/activation errors use the same fallback. */ }
  }
  fallback(text); return false;
}
export class ResultsControls {
  private dialog: HTMLDialogElement | null = null;
  private readonly button: HTMLButtonElement;
  private readonly status: HTMLElement;
  private readonly device: HTMLInputElement;
  private readonly os: HTMLInputElement;
  private readonly browser: HTMLInputElement;
  private readonly userAgent: string;

  private readonly sample: () => Omit<ReportInput, 'environment' | 'exportedAt'> | null;

  private readonly translate: (text: string) => string;

  constructor(container: HTMLElement, sample: () => Omit<ReportInput, 'environment' | 'exportedAt'> | null,
    translate: (text: string) => string = text => text) {
    this.translate = translate;
    this.sample = sample;
    const field = <T extends HTMLElement>(selector: string): T => {
      const node = container.querySelector<T>(selector);
      if (!node) throw new Error(`Missing results control: ${selector}`);
      return node;
    };
    this.button = field('[data-copy-results]'); this.status = field('[data-copy-status]');
    this.device = field('[data-report-device]'); this.os = field('[data-report-os]'); this.browser = field('[data-report-browser]');
    const env = identifyEnvironment(typeof navigator === 'undefined' ? '' : navigator.userAgent,
      typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints);
    this.userAgent = env.userAgent; this.device.value = env.device; this.os.value = env.os; this.browser.value = env.browser;
    this.button.addEventListener('click', () => { void this.copy(); });
  }
  private async copy(): Promise<void> {
    const sample = this.sample();
    if (!sample) { this.status.textContent = this.translate('No measurement available yet'); return; }
    const text = formatResults({ ...sample, environment: {device: this.device.value, os: this.os.value, browser: this.browser.value, userAgent: this.userAgent},
      exportedAt: new Date().toISOString() });
    this.button.disabled = true; this.status.textContent = this.translate('Copying…');
    try {
      const write = typeof navigator !== 'undefined' && navigator.clipboard?.writeText ?
        (value: string) => navigator.clipboard.writeText(value) : undefined;
      const copied = await copyOrFallback(text, write, value => this.showFallback(value));
      this.status.textContent = this.translate(copied ? 'Copied' : 'Select and copy the results');
    } finally { this.button.disabled = false; }
  }
  private showFallback(text: string): void {
    if (!this.dialog) {
      const dialog = document.createElement('dialog'); dialog.className = 'results-dialog';
      dialog.innerHTML = `<h2>Copy results</h2><p>Clipboard unavailable. Select all and copy the text below.</p><textarea readonly aria-label="Measurement results" rows="12" spellcheck="false"></textarea><div class="results-dialog-actions"><button type="button" data-select-all>Select all</button><button type="button" data-close-results>Close</button></div>`;
      const textarea = dialog.querySelector('textarea')!;
      const select = () => { textarea.focus(); textarea.select(); textarea.setSelectionRange(0, textarea.value.length); };
      dialog.querySelector('[data-select-all]')!.addEventListener('click', select);
      dialog.querySelector('[data-close-results]')!.addEventListener('click', () => dialog.close());
      dialog.addEventListener('close', () => { this.button.focus(); });
      document.body.append(dialog); this.dialog = dialog;
    }
    const dialog = this.dialog;
    dialog.setAttribute('aria-label', this.translate('Copy measurement results'));
    dialog.querySelector('h2')!.textContent = this.translate('Copy results');
    dialog.querySelector('p')!.textContent = this.translate('Clipboard unavailable. Select all and copy the text below.');
    dialog.querySelector('[data-select-all]')!.textContent = this.translate('Select all');
    dialog.querySelector('[data-close-results]')!.textContent = this.translate('Close');
    const textarea = dialog.querySelector('textarea')!;
    textarea.setAttribute('aria-label', this.translate('Measurement results'));
    textarea.value = text;
    if (!this.dialog.open) this.dialog.showModal();
    textarea.focus(); textarea.select(); textarea.setSelectionRange(0, textarea.value.length);
  }
  reset(): void { this.status.textContent = ''; if (this.dialog?.open) this.dialog.close(); }
  dispose(): void { this.dialog?.remove(); this.dialog = null; }
}
