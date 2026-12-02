import type { FaceLandmarker, FaceLandmarkerOptions, HandLandmarker, HandLandmarkerOptions, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { ASSET_PATHS } from './config.ts';
import type { Size } from './crop.ts';

export type Delegate = 'GPU' | 'CPU';
export interface TransformationMatrix {
  readonly rows: number;
  readonly columns: number;
  readonly data: readonly number[];
}
export interface HandObservation {
  readonly landmarks: readonly NormalizedLandmark[];
  readonly handedness: 'Left' | 'Right' | 'Unknown';
  readonly confidence: number;
}

/** Original, unmirrored, uncropped model coordinates. No drawing decisions here. */
export interface PerceptionResult {
  readonly timestampMs: number;
  readonly sourceSize: Size;
  readonly faceLandmarks: readonly (readonly NormalizedLandmark[])[];
  readonly faceBlendshapes: readonly Readonly<Record<string, number>>[];
  readonly facialTransformationMatrixes: readonly TransformationMatrix[];
  readonly hands: readonly HandObservation[];
  readonly timings: { readonly faceMs: number; readonly handMs: number };
  readonly delegates: { readonly face: Delegate; readonly hand: Delegate };
  readonly faceCount: number;
  readonly handCount: number;
  readonly hasFace: boolean;
}

export class VisionError extends Error {
  constructor(message: string, cause?: unknown) {
    super(message, { cause });
    this.name = 'VisionError';
  }
}

export class VisionPipeline {
  readonly delegates: PerceptionResult['delegates'];
  private readonly face: FaceLandmarker;
  private readonly hand: HandLandmarker;
  private lastTimestampMs = -1;
  private closed = false;

  constructor(face: FaceLandmarker, hand: HandLandmarker, delegates: PerceptionResult['delegates']) {
    this.face = face;
    this.hand = hand;
    this.delegates = delegates;
  }

  detect(video: HTMLVideoElement, timestampMs: number): PerceptionResult {
    if (this.closed) throw new VisionError('Tracking has stopped. Start the camera again.');
    if (!Number.isFinite(timestampMs)) throw new VisionError('The video frame timestamp is invalid.');
    const timestamp = Math.max(timestampMs, this.lastTimestampMs + 1);
    this.lastTimestampMs = timestamp;
    const started = performance.now();
    let result;
    try { result = this.face.detectForVideo(video, timestamp); }
    catch (error) {
      throw new VisionError('Face tracking could not process this frame. Stop and start the camera to retry.', error);
    }
    const faceMs = performance.now() - started;
    const handStarted = performance.now();
    let handResult;
    try { handResult = this.hand.detectForVideo(video, timestamp); }
    catch (error) {
      throw new VisionError('Hand tracking could not process this frame. Stop and start the camera to retry.', error);
    }
    const handMs = performance.now() - handStarted;
    const hands: HandObservation[] = handResult.landmarks.map((landmarks, index) => {
      const category = handResult.handedness[index]?.[0];
      const label = category?.categoryName;
      return { landmarks, handedness: label === 'Left' || label === 'Right' ? label : 'Unknown',
        confidence: category?.score ?? 0 };
    });
    const faceCount = result.faceLandmarks.length;
    return {
      timestampMs: timestamp,
      sourceSize: { width: video.videoWidth, height: video.videoHeight },
      faceLandmarks: result.faceLandmarks,
      faceBlendshapes: result.faceBlendshapes.map(({ categories }) =>
        Object.fromEntries(categories.map(({ categoryName, score }) => [categoryName, score]))),
      facialTransformationMatrixes: result.facialTransformationMatrixes.map((matrix) => ({
        rows: matrix.rows, columns: matrix.columns, data: [...matrix.data],
      })),
      hands, timings: { faceMs, handMs }, delegates: this.delegates,
      faceCount, handCount: hands.length, hasFace: faceCount > 0,
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    try { this.hand.close(); } finally { this.face.close(); }
  }
}

type ProgressListener = (message: string) => void;
let initializationTail: Promise<void> = Promise.resolve();

/** Serialize initialization so cancel/retry cannot overlap global wasm loaders. */
export function createVisionPipeline(signal: AbortSignal, progress: ProgressListener): Promise<VisionPipeline> {
  const result = initializationTail.then(() => initialize(signal, progress));
  initializationTail = result.then(() => {}, () => {});
  return result;
}

async function initialize(signal: AbortSignal, progress: ProgressListener): Promise<VisionPipeline> {
  const resource: { face: FaceLandmarker | null; hand: HandLandmarker | null } = { face: null, hand: null };
  try {
    signal.throwIfAborted();
    progress('Preparing the vision runtime…');
    const { FaceLandmarker, HandLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    signal.throwIfAborted();
    const files = await FilesetResolver.forVisionTasks(ASSET_PATHS.wasm);
    signal.throwIfAborted();
    const modelAssetBuffer = await loadModel(ASSET_PATHS.faceModel, 'face', signal, progress);
    signal.throwIfAborted();
    const options = (delegate: Delegate): FaceLandmarkerOptions => ({
      baseOptions: { modelAssetBuffer, delegate },
      runningMode: 'VIDEO', numFaces: 1,
      outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
    });
    const face = await withDelegateFallback('face', (delegate) =>
      FaceLandmarker.createFromOptions(files, options(delegate)), signal, progress);
    resource.face = face.task;
    const handBuffer = await loadModel(ASSET_PATHS.handModel, 'hand', signal, progress);
    const handOptions = (delegate: Delegate): HandLandmarkerOptions => ({
      baseOptions: { modelAssetBuffer: handBuffer, delegate }, runningMode: 'VIDEO', numHands: 2,
    });
    const hand = await withDelegateFallback('hand', (delegate) =>
      HandLandmarker.createFromOptions(files, handOptions(delegate)), signal, progress);
    resource.hand = hand.task;
    signal.throwIfAborted();
    return new VisionPipeline(resource.face, resource.hand, { face: face.delegate, hand: hand.delegate });
  } catch (error) {
    try { resource.hand?.close(); } finally { resource.face?.close(); }
    if (signal.aborted) throw new DOMException('Tracking initialization canceled.', 'AbortError');
    throw new VisionError('Face and hand tracking could not load. Check your connection and reload to retry the local model and WebAssembly files.', error);
  }
}

async function loadModel(path: string, label: string, signal: AbortSignal, progress: ProgressListener): Promise<Uint8Array> {
  signal.throwIfAborted();
  progress(`Loading the ${label} model…`);
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`${label} model: HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  signal.throwIfAborted();
  return bytes;
}

async function withDelegateFallback<T extends { close(): void }>(label: string,
  create: (delegate: Delegate) => Promise<T>, signal: AbortSignal,
  progress: ProgressListener): Promise<{ task: T; delegate: Delegate }> {
  signal.throwIfAborted();
  let delegate: Delegate = 'GPU';
  let task: T;
  progress(`Starting ${label} tracking on GPU…`);
  try { task = await create('GPU'); }
  catch (error) {
    signal.throwIfAborted();
    console.info(`GPU ${label} tracking was unavailable; trying CPU.`, error);
    progress(`GPU unavailable. Starting ${label} tracking on CPU…`);
    delegate = 'CPU';
    task = await create('CPU');
  }
  if (signal.aborted) { task.close(); signal.throwIfAborted(); }
  return { task, delegate };
}
