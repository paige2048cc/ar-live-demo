import type { FaceLandmarker, FaceLandmarkerOptions, NormalizedLandmark } from '@mediapipe/tasks-vision';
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
  readonly timings: { readonly faceMs: number; readonly handMs: number | null };
  readonly delegates: { readonly face: Delegate; readonly hand: Delegate | null };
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
  readonly delegate: Delegate;
  private readonly face: FaceLandmarker;
  private lastTimestampMs = -1;
  private closed = false;

  constructor(face: FaceLandmarker, delegate: Delegate) {
    this.face = face;
    this.delegate = delegate;
  }

  detect(video: HTMLVideoElement, timestampMs: number): PerceptionResult {
    if (this.closed) throw new VisionError('Face tracking has stopped. Start the camera again.');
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
      hands: [], timings: { faceMs, handMs: null },
      delegates: { face: this.delegate, hand: null },
      faceCount, handCount: 0, hasFace: faceCount > 0,
    };
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.face.close();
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
  const resource: { face: FaceLandmarker | null } = { face: null };
  try {
    signal.throwIfAborted();
    progress('Preparing the vision runtime…');
    const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    signal.throwIfAborted();
    const files = await FilesetResolver.forVisionTasks(ASSET_PATHS.wasm);
    signal.throwIfAborted();
    progress('Loading the face model…');
    const response = await fetch(ASSET_PATHS.faceModel, { signal });
    if (!response.ok) throw new Error(`Face model: HTTP ${response.status}`);
    const modelAssetBuffer = new Uint8Array(await response.arrayBuffer());
    signal.throwIfAborted();
    const options = (delegate: Delegate): FaceLandmarkerOptions => ({
      baseOptions: { modelAssetBuffer, delegate },
      runningMode: 'VIDEO', numFaces: 1,
      outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
    });
    let delegate: Delegate = 'GPU';
    progress('Starting face tracking on GPU…');
    try { resource.face = await FaceLandmarker.createFromOptions(files, options('GPU')); }
    catch (error) {
      signal.throwIfAborted();
      console.info('GPU face tracking was unavailable; trying CPU.', error);
      progress('GPU unavailable. Starting face tracking on CPU…');
      delegate = 'CPU';
      resource.face = await FaceLandmarker.createFromOptions(files, options('CPU'));
    }
    signal.throwIfAborted();
    return new VisionPipeline(resource.face, delegate);
  } catch (error) {
    resource.face?.close();
    if (signal.aborted) throw new DOMException('Face tracking initialization canceled.', 'AbortError');
    throw new VisionError('Face tracking could not load. Check your connection and reload to retry the local model and WebAssembly files.', error);
  }
}
