import type { PerceptionResult } from '../vision.ts';
import type { Stage, StageBounds } from '../shared/stage.ts';
import type { ViewObstacles } from '../shared/obstacles.ts';
import type { ResourceScope } from './resources.ts';
export type ParameterValue = number | boolean | string;
export type GiftParameter = { readonly id: string; readonly label: string } & (
  {readonly kind:'number'; readonly default:number; readonly min:number; readonly max:number; readonly step:number} |
  {readonly kind:'boolean'; readonly default:boolean} |
  {readonly kind:'select'; readonly default:string; readonly options:readonly string[]});
export interface GiftContext {
  readonly signal: AbortSignal;
  readonly resources: ResourceScope;
  readonly parameters: Readonly<Record<string, ParameterValue>>;
  readonly stage: Stage;
  readonly audienceLikes: number;
  setDiagnostics(values: Readonly<Record<string, ParameterValue | null>>): void;
}
export interface GiftFrame {
  readonly timestampMs: number; readonly deltaMs: number; readonly elapsedMs: number; readonly remainingMs: number;
  readonly perception: PerceptionResult; readonly stage: Stage; readonly bounds: StageBounds;
  readonly obstacles: readonly ViewObstacles[];
  readonly diagnosticsVisible?: boolean;
  readonly fullscreenView?: boolean;
  /** Full camera frame before crop, debug drawing, or view mirroring. */
  readonly video: HTMLVideoElement;
  /** Draw once into this original-direction stage; never draw text or flip X. */
  readonly canvas: HTMLCanvasElement; readonly context: CanvasRenderingContext2D;
}
export interface GiftMetadata {
  readonly id: string; readonly name: string; readonly price: number; readonly icon: string;
  readonly prompt: string; readonly durationMs: number; readonly order?: number;
  readonly debugActionLabel?: string;
  readonly isAr: boolean; readonly interaction?: boolean; readonly parameters?: readonly GiftParameter[];
}
export interface GiftDefinition extends GiftMetadata {
  onEnter(context: GiftContext): void | Promise<void>;
  onFrame(frame: GiftFrame, context: GiftContext): void;
  onDebugAction?(context: GiftContext): void;
  onExit(context: GiftContext): void | Promise<void>;
}
/** Typed per-run state; callbacks cannot accidentally share a previous run's resources. */
export interface GiftImplementation<T> extends GiftMetadata {
  onEnter(context: GiftContext): T | Promise<T>;
  onFrame(frame: GiftFrame, state: T, context: GiftContext): void;
  onDebugAction?(state: T, context: GiftContext): void;
  onExit(state: T | undefined, context: GiftContext): void | Promise<void>;
}
export function defineGift<T>(implementation: GiftImplementation<T>): GiftDefinition {
  const runs = new WeakMap<GiftContext,{state:T}>();
  return { ...implementation,
    async onEnter(context) { runs.set(context,{state:await implementation.onEnter(context)}); },
    onFrame(frame,context) { const run=runs.get(context); if(run) implementation.onFrame(frame,run.state,context); },
    onDebugAction(context) {
      const run = runs.get(context);
      if (run) implementation.onDebugAction?.(run.state, context);
    },
    async onExit(context) { const run=runs.get(context); runs.delete(context); await implementation.onExit(run?.state,context); },
  };
}
