import type { GiftEvents } from '../events.ts';
import type { Stage } from '../shared/stage.ts';
import { stageBounds } from '../shared/stage.ts';
import { ResourceScope } from './resources.ts';
import type { GiftRegistry } from './registry.ts';
import type { GiftParameters } from './parameters.ts';
import type { GiftContext, GiftDefinition, GiftFrame, ParameterValue } from './types.ts';
export interface GiftStatus {
  readonly activeId: string | null;
  readonly phase: 'idle' | 'entering' | 'active' | 'exiting';
  readonly prompt: string;
  readonly remainingMs: number;
  readonly waiting: number;
  readonly audienceLikes: number;
  readonly diagnostics: Readonly<Record<string, ParameterValue | null>>;
  readonly error: string | null;
}
interface Run {
  gift: GiftDefinition; context: GiftContext; abort: AbortController; resources: ResourceScope;
  phase: 'entering' | 'active' | 'exiting'; remaining: number; elapsed: number; audienceLikes: number;
  enter: Promise<void>; exit?: Promise<void>; diagnostics: Readonly<Record<string, ParameterValue | null>>;
}
export type FrameInput = Pick<GiftFrame, 'perception' | 'stage' | 'video' | 'canvas' | 'context' | 'obstacles' | 'diagnosticsVisible' | 'fullscreenView'>;
/** One lifecycle at a time, including async entry and cleanup. Uses the app's sole rAF. */
export class GiftScheduler {
  private current: Run | null = null;
  private readonly queue: {gift: GiftDefinition; duration: number}[] = [];
  private readonly listeners = new Set<(status: GiftStatus) => void>();
  private ready = false;
  private paused = false;
  private lastTime: number | null = null;
  private error: string | null = null;
  private readonly unsubscribe: () => void;
  private readonly registry: GiftRegistry;
  private readonly parameters: GiftParameters;
  private readonly getStage: () => Stage;
  constructor(registry: GiftRegistry, events: GiftEvents, parameters: GiftParameters, getStage: () => Stage) {
    this.registry = registry; this.parameters = parameters; this.getStage = getStage;
    const unsubscribeGift = events.on('gift:received', event => this.receive(event.id));
    const unsubscribeLikes = events.on('audience:liked', ({ count }) => {
      const run = this.current;
      if (!run || run.phase === 'exiting' || !this.ready || this.paused) return;
      run.audienceLikes = Math.min(Number.MAX_SAFE_INTEGER, run.audienceLikes + count);
      this.notify();
    });
    this.unsubscribe = () => { unsubscribeGift(); unsubscribeLikes(); };
  }
  get needsFrame(): boolean { return this.current?.phase === 'active'; }
  snapshot(): GiftStatus {
    const run = this.current;
    return {activeId: run?.gift.id ?? null, phase: run?.phase ?? 'idle', prompt: run?.gift.prompt ?? '',
      remainingMs: run?.remaining ?? 0, audienceLikes: run?.audienceLikes ?? 0, waiting: this.queue.length, diagnostics: {...run?.diagnostics}, error: this.error};
  }
  onChange(listener: (status: GiftStatus) => void): () => void {
    this.listeners.add(listener); listener(this.snapshot()); return () => this.listeners.delete(listener);
  }
  private notify(): void { const status = this.snapshot(); for (const listener of this.listeners) listener(status); }
  private report = (error: unknown): void => {
    this.error = `Gift unavailable: ${error instanceof Error ? error.message : String(error)}`;
    console.warn(this.error); this.notify();
  };
  setReady(ready: boolean): void { this.ready = ready; if (ready) this.pump(); }
  pause(): void { this.paused = true; this.lastTime = null; }
  resume(): void { this.paused = false; this.lastTime = null; this.pump(); }
  receive(id: string): void {
    const gift = this.registry.get(id);
    if (!gift) { this.report(`Unknown gift: ${id}`); return; }
    const parameter = this.parameters.get(id).durationMs;
    const duration = typeof parameter === 'number' && parameter >= 0 ? parameter : gift.durationMs;
    if (this.current?.gift.id === id && this.current.phase !== 'exiting') {
      this.current.remaining += duration; this.notify(); return;
    }
    this.queue.push({gift, duration}); this.notify(); this.pump();
  }
  private pump(): void {
    if (this.current) return;
    const next = this.queue[0];
    // Receipt-only placeholders do not need a camera or a frame loop.
    if (!next || next.duration > 0 && (!this.ready || this.paused)) return;
    this.queue.shift();
    this.error = null;
    const abort = new AbortController(), resources = new ResourceScope(this.report);
    const owner = this;
    let run: Run;
    const context: GiftContext = {
      signal: abort.signal, resources,
      get parameters() { return owner.parameters.get(next.gift.id); },
      get stage() { return owner.getStage(); },
      get audienceLikes() { return run.audienceLikes; },
      setDiagnostics(values) { if (owner.current === run && !abort.signal.aborted) run.diagnostics = {...values}; },
    };
    run = {gift: next.gift, context, abort, resources, phase: 'entering', remaining: next.duration, elapsed: 0, audienceLikes: 0,
      enter: Promise.resolve(), diagnostics: {}};
    this.current = run; this.lastTime = null; this.notify();
    // Schedule hooks after run identity and its entry promise have been installed.
    run.enter = Promise.resolve().then(() => { abort.signal.throwIfAborted(); return run.gift.onEnter(context); });
    void run.enter.then(() => {
      if (abort.signal.aborted) return;
      run.phase = 'active'; this.lastTime = null; this.notify();
      if (run.remaining === 0) void this.finish(run);
    }, error => { if (!abort.signal.aborted) this.report(error); void this.finish(run); });
  }
  private finish(run: Run): Promise<void> {
    if (run.exit) return run.exit;
    run.phase = 'exiting'; run.abort.abort(); this.notify();
    run.exit = Promise.resolve().then(async () => {
      try { await run.enter; } catch { /* Entry failure is already reported. */ }
      try { await run.gift.onExit(run.context); } catch (error) { this.report(error); }
      await run.resources.dispose();
      if (this.current === run) { this.current = null; this.lastTime = null; this.notify(); this.pump(); }
    });
    return run.exit;
  }
  runDebugAction(id: string): void {
    const run = this.current;
    if (!run || run.gift.id !== id || run.phase !== 'active' || this.paused) return;
    try { run.gift.onDebugAction?.(run.context); }
    catch (error) { this.report(error); void this.finish(run); }
  }
  frame(timestampMs: number, input: FrameInput): void {
    const run = this.current;
    if (!run || run.phase !== 'active' || this.paused || !this.ready) return;
    const delta = this.lastTime === null ? 0 : Math.max(0, timestampMs - this.lastTime);
    this.lastTime = timestampMs;
    run.elapsed += delta; run.remaining = Math.max(0, run.remaining - delta);
    if (run.remaining === 0) { void this.finish(run); return; }
    input.context.save();
    try { run.gift.onFrame({...input, timestampMs, deltaMs: delta, elapsedMs: run.elapsed,
      remainingMs: run.remaining, bounds: stageBounds(input.stage)}, run.context); }
    catch (error) { this.report(error); void this.finish(run); }
    finally { input.context.restore(); }
  }
  stop(): Promise<void> {
    this.ready = false; this.queue.length = 0; this.lastTime = null;
    const ending = this.current ? this.finish(this.current) : Promise.resolve();
    this.notify(); return ending;
  }
  async dispose(): Promise<void> { this.unsubscribe(); await this.stop(); this.listeners.clear(); }
}
