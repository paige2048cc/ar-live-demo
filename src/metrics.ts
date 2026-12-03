/** Measurement only: never changes fetch policy, resource URLs or initialization order. */
export const STARTUP_STAGES = {
  wasmDownload: 'Wasm binary fetch', wasmLoaderDownload: 'Wasm loader JS fetch',
  faceDownload: 'Face model fetch', handDownload: 'Hand model fetch',
  faceInit: 'Face initialization', handInit: 'Hand initialization',
  firstFaceInference: 'First face inference', firstHandInference: 'First hand inference',
  firstFrameInference: 'First frame inference',
} as const;
export type StartupStage = keyof typeof STARTUP_STAGES;
export const STARTUP_MILESTONES = {
  cameraReady: 'Start → camera ready', cameraVisible: 'Start → camera presented',
  faceReady: 'Start → first face inference', handReady: 'Start → first hand inference',
  liveRoomVisible: 'Start → LIVE room presented',
} as const;
export type StartupMilestone = keyof typeof STARTUP_MILESTONES;
export interface TimingSpan { readonly startMs: number; readonly durationMs: number }
export interface RuntimeRequest {
  readonly file: string; readonly kind: 'binary' | 'loader';
  readonly startMs: number; readonly durationMs: number;
  readonly transferBytes: number; readonly encodedBytes: number; readonly decodedBytes: number;
}
export interface StartupSnapshot {
  readonly schema: 'N1'; readonly startedAt: string; readonly startFromNavigationMs: number;
  readonly status: 'loading' | 'complete' | 'failed' | 'canceled';
  readonly stages: Readonly<Partial<Record<StartupStage, TimingSpan>>>;
  readonly milestones: Readonly<Partial<Record<StartupMilestone, number>>>;
  readonly firstContentfulPaintMs: number | null;
  readonly runtimeRequests: readonly RuntimeRequest[];
  readonly runtimeCache: 'network transfers observed' | 'zero-byte transfers observed' | 'unavailable';
}

/** Union of request intervals: overlapping requests are not counted twice. */
export function requestDuration(requests: readonly RuntimeRequest[]): TimingSpan | null {
  if (!requests.length) return null;
  const intervals = requests.map(r => [r.startMs, r.startMs + r.durationMs] as const).sort((a, b) => a[0] - b[0]);
  let start = intervals[0]![0], end = intervals[0]![1], duration = 0;
  for (const interval of intervals.slice(1)) {
    if (interval[0] > end) { duration += end - start; start = interval[0]; }
    end = Math.max(end, interval[1]);
  }
  return { startMs: intervals[0]![0], durationMs: duration + end - start };
}

export class StartupMeasurement {
  private readonly started = performance.now();
  private readonly startedAt = new Date().toISOString();
  private readonly spans: Partial<Record<StartupStage, TimingSpan>> = {};
  private readonly milestones: Partial<Record<StartupMilestone, number>> = {};
  private requests: RuntimeRequest[] = [];
  private status: StartupSnapshot['status'] = 'loading';

  record(stage: StartupStage, start: number, end = performance.now()): void {
    if (this.spans[stage] || this.status === 'failed' || this.status === 'canceled') return;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return;
    this.spans[stage] = { startMs: start - this.started, durationMs: end - start };
    console.info(`[N1 timing] ${STARTUP_STAGES[stage]}: ${(end - start).toFixed(1)} ms`);
  }

  mark(milestone: StartupMilestone, at = performance.now()): void {
    if (this.milestones[milestone] !== undefined || this.status === 'failed' || this.status === 'canceled') return;
    this.milestones[milestone] = at - this.started;
    if (milestone === 'cameraVisible') this.status = 'complete';
  }

  captureRuntimeRequests(): void {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    this.requests = entries.flatMap(entry => {
      let url: URL;
      try { url = new URL(entry.name); } catch { return []; }
      if (typeof location !== 'undefined' && url.origin !== location.origin) return [];
      if (entry.startTime < this.started || entry.responseEnd <= 0 || !url.pathname.startsWith('/mediapipe/wasm/')) return [];
      const kind = url.pathname.endsWith('.wasm') ? 'binary' : url.pathname.endsWith('.js') ? 'loader' : null;
      if (!kind) return [];
      return [{ file: url.pathname.split('/').at(-1)!, kind, startMs: entry.startTime - this.started,
        durationMs: entry.responseEnd - entry.startTime, transferBytes: entry.transferSize,
        encodedBytes: entry.encodedBodySize, decodedBytes: entry.decodedBodySize }];
    });
    for (const [stage, kind] of [['wasmDownload', 'binary'], ['wasmLoaderDownload', 'loader']] as const) {
      const span = requestDuration(this.requests.filter(request => request.kind === kind));
      if (span) this.spans[stage] = span;
    }
  }

  finish(status: 'failed' | 'canceled'): void {
    if (this.status !== 'loading') return;
    this.status = status; this.captureRuntimeRequests();
    this.logReport();
  }

  snapshot(): StartupSnapshot {
    const firstPaint = performance.getEntriesByType('paint').find(entry => entry.name === 'first-contentful-paint');
    return { schema: 'N1', startedAt: this.startedAt, startFromNavigationMs: this.started, status: this.status,
      stages: { ...this.spans }, milestones: { ...this.milestones }, firstContentfulPaintMs: firstPaint?.startTime ?? null,
      runtimeRequests: this.requests.map(request => ({ ...request })),
      runtimeCache: !this.requests.length ? 'unavailable' : this.requests.some(request => request.transferBytes === 0) ?
        'zero-byte transfers observed' : 'network transfers observed' };
  }

  logReport(): void {
    const report = this.snapshot();
    console.table(Object.entries(report.stages).map(([stage, span]) => ({ stage,
      startMs: Number(span.startMs.toFixed(1)), durationMs: Number(span.durationMs.toFixed(1)) })));
    console.info(`[N1 startup] ${JSON.stringify(report)}`);
  }
}
