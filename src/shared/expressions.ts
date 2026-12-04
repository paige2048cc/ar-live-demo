export interface ExpressionState {
  readonly raw: Readonly<Record<string, number>>;
  readonly baseline: Readonly<Record<string, number>>;
  readonly relative: Readonly<Record<string, number>>;
  readonly calibrated: boolean;
}
export const BASELINE_CONFIG = { initialMs: 1000, sampleMs: 100, windowMs: 10000, quantile: .2, adaptationMs: 8000 } as const;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
/** Per-camera-session perception service. Gifts read snapshots, never own calibration. */
export class ExpressionBaseline {
  private samples: {time: number; values: Record<string, number>}[] = [];
  private baseline: Record<string, number> = {};
  private observedMs = 0;
  private lastSeen: number | null = null;
  private last: number | null = null;
  private calibrated = false;
  update(scores: Readonly<Record<string, number>> | undefined, time: number): ExpressionState {
    if (!scores) { this.lastSeen = null; return { raw: {}, baseline: {...this.baseline}, relative: {}, calibrated: this.calibrated }; }
    const raw = Object.fromEntries(Object.entries(scores).filter(([,v]) => Number.isFinite(v)).map(([k,v]) => [k,clamp(v)]));
    if (this.lastSeen !== null) this.observedMs += Math.max(0, Math.min(time - this.lastSeen, BASELINE_CONFIG.sampleMs));
    this.lastSeen = time;
    if (this.last === null || time - this.last >= BASELINE_CONFIG.sampleMs) {
      const delta = this.last === null ? 0 : Math.min(time - this.last, BASELINE_CONFIG.sampleMs * 2); this.last = time;
      this.samples.push({time,values:raw});
      this.samples = this.samples.filter(s => time - s.time <= BASELINE_CONFIG.windowMs).slice(-120);
      this.calibrated = this.observedMs >= BASELINE_CONFIG.initialMs;
      for (const key of Object.keys(raw)) {
        const values = this.samples.map(s=>s.values[key]).filter((v): v is number => v !== undefined).sort((a,b)=>a-b);
        const initial = values.reduce((a,b)=>a+b,0)/values.length;
        const relaxed = values[Math.floor((values.length-1)*BASELINE_CONFIG.quantile)]!;
        this.baseline[key] = !this.calibrated ? initial : (this.baseline[key] ?? relaxed) + (relaxed-(this.baseline[key] ?? relaxed)) * (1-Math.exp(-delta/BASELINE_CONFIG.adaptationMs));
      }
    }
    const relative = Object.fromEntries(Object.entries(raw).map(([key,value]) => {
      const base = this.baseline[key] ?? 0;
      return [key,clamp((value-base)/Math.max(.05,1-base))];
    }));
    return {raw,baseline:{...this.baseline},relative,calibrated:this.calibrated};
  }
}
export type ExpressionName = 'happy' | 'surprised' | 'angry' | 'kiss' | 'neutral';
export const EXPRESSION_THRESHOLDS = { smile: .35, jawOpen: .45, browDown: .25, mouthPucker: .6 } as const;
/** Classification always uses baseline-relative coefficients. */
export function classifyExpression(state: ExpressionState, thresholds: {smile:number; jawOpen:number; browDown:number; mouthPucker:number} = EXPRESSION_THRESHOLDS): ExpressionName {
  if (!state.calibrated || !Object.keys(state.raw).length) return 'neutral';
  const s = state.relative;
  if ((s.mouthPucker ?? 0) >= thresholds.mouthPucker) return 'kiss';
  if ((s.jawOpen ?? 0) >= thresholds.jawOpen) return 'surprised';
  if (((s.browDownLeft ?? 0)+(s.browDownRight ?? 0))/2 >= thresholds.browDown) return 'angry';
  if (((s.mouthSmileLeft ?? 0)+(s.mouthSmileRight ?? 0))/2 >= thresholds.smile) return 'happy';
  return 'neutral';
}
