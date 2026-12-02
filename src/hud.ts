import type { PerceptionResult } from './vision.ts';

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

export class FaceHud {
  private readonly time: HTMLElement;
  private readonly count: HTMLElement;
  private readonly delegate: HTMLElement;
  private readonly fields: { name: ExpressionName; value: HTMLElement; meter: HTMLMeterElement }[];
  private lastUpdate = -Infinity;
  private lastHasFace: boolean | null = null;

  constructor(container: HTMLElement) {
    container.innerHTML = `
      <div class="hud-heading"><h2>Face tracking</h2><span data-stat="delegate">—</span></div>
      <dl class="hud-summary"><div><dt>Face time</dt><dd data-stat="time">—</dd></div><div><dt>Faces</dt><dd data-stat="count">—</dd></div></dl>
      <div class="expression-list">${expressionLabels.map((name) => `
        <div class="expression-row"><label for="expression-${name}">${name === 'mouthSmile' ? 'mouthSmile (avg)' : name}</label><output data-expression="${name}">—</output><meter id="expression-${name}" min="0" max="1" value="0"></meter></div>
      `).join('')}</div>`;
    function element<T extends HTMLElement>(selector: string): T {
      const found = container.querySelector<T>(selector);
      if (!found) throw new Error(`Missing debug field: ${selector}`);
      return found;
    }
    this.time = element('[data-stat="time"]');
    this.count = element('[data-stat="count"]');
    this.delegate = element('[data-stat="delegate"]');
    this.fields = expressionLabels.map((name) => ({ name,
      value: element(`[data-expression="${name}"]`), meter: element<HTMLMeterElement>(`#expression-${name}`),
    }));
  }

  update(frame: PerceptionResult): void {
    if (frame.timestampMs - this.lastUpdate < 100 && this.lastHasFace === frame.hasFace) return;
    this.lastUpdate = frame.timestampMs;
    this.lastHasFace = frame.hasFace;
    this.delegate.textContent = frame.delegates.face;
    this.time.textContent = `${frame.timings.faceMs.toFixed(1)} ms`;
    this.count.textContent = String(frame.faceCount);
    const expressions = readExpressions(frame);
    for (const { name, value, meter } of this.fields) {
      value.textContent = expressions ? expressions[name].toFixed(3) : '—';
      meter.value = expressions?.[name] ?? 0;
    }
  }

  reset(): void {
    this.lastUpdate = -Infinity;
    this.lastHasFace = null;
    this.time.textContent = this.count.textContent = this.delegate.textContent = '—';
    for (const { value, meter } of this.fields) { value.textContent = '—'; meter.value = 0; }
  }
}
