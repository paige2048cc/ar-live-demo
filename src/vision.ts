import type { FaceLandmarker, FaceLandmarkerOptions, HandLandmarker, HandLandmarkerOptions, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { ASSET_PATHS, VISION_LOAD_TIMEOUT_MS, VISION_RESOURCE_VERSION } from './config.ts';
import type { Size } from './crop.ts';
import { createDownloadMode, coldResourceUrl, taskDownloadMode } from './download-mode.ts';
import type { StartupMeasurement, StartupSnapshot } from './metrics.ts';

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
  readonly startup?: StartupSnapshot | undefined;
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
  private firstFrame = true;
  private readonly measurement: StartupMeasurement | undefined;

  constructor(face: FaceLandmarker, hand: HandLandmarker, delegates: PerceptionResult['delegates'], measurement?: StartupMeasurement) {
    this.face = face;
    this.hand = hand;
    this.delegates = delegates;
    this.measurement = measurement;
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
    const faceEnded = performance.now();
    const faceMs = faceEnded - started;
    const handStarted = performance.now();
    let handResult;
    try { handResult = this.hand.detectForVideo(video, timestamp); }
    catch (error) {
      throw new VisionError('Hand tracking could not process this frame. Stop and start the camera to retry.', error);
    }
    const handEnded = performance.now();
    const handMs = handEnded - handStarted;
    if (this.firstFrame) {
      this.firstFrame = false;
      this.measurement?.record('firstFaceInference', started, faceEnded);
      this.measurement?.record('firstHandInference', handStarted, handEnded);
      this.measurement?.record('firstFrameInference', started, handEnded);
      this.measurement?.mark('faceReady', faceEnded);
      this.measurement?.mark('handReady', handEnded);
      this.measurement?.captureRuntimeRequests();
    }
    const hands: HandObservation[] = handResult.landmarks.map((landmarks, index) => {
      const category = handResult.handedness[index]?.[0];
      const label = category?.categoryName;
      return { landmarks, handedness: label === 'Left' || label === 'Right' ? label : 'Unknown',
        confidence: category?.score ?? 0 };
    });
    const faceCount = result.faceLandmarks.length;
    return {
      timestampMs: timestamp, startup: this.measurement?.snapshot(),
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
    closeTask(this.hand);
    closeTask(this.face);
  }
}

type ProgressListener = (message: string) => void;
let initializationTail: Promise<void> = Promise.resolve();
let awaitingRuntimeRecovery = false;

/** Serialize initialization so cancel/retry cannot overlap global wasm loaders. */
export function createVisionPipeline(signal: AbortSignal, progress: ProgressListener, measurement?: StartupMeasurement): Promise<VisionPipeline> {
  if (signal.aborted) return Promise.reject(new DOMException('Tracking initialization canceled.', 'AbortError'));
  if (awaitingRuntimeRecovery) return Promise.reject(new VisionError('The vision runtime is still resetting. Reload this page before trying again.'));
  const controller = new AbortController();
  let expired = false;
  let timeout: ReturnType<typeof setTimeout>;
  const operation = initializationTail.then(() => initialize(controller.signal, progress, measurement));
  // The underlying SDK cannot always cancel wasm initialization. Keep it serialized
  // even if the UI's bounded wait ends, and release any task that arrives late.
  initializationTail = operation.then(() => {}, () => {});
  const recover = (): void => { if (expired) awaitingRuntimeRecovery = false; };
  void operation.then(recover, recover);
  let abort: () => void;
  const result = new Promise<VisionPipeline>((resolve, reject) => {
    abort = () => {
      controller.abort();
      reject(new DOMException('Tracking initialization canceled.', 'AbortError'));
    };
    signal.addEventListener('abort', abort, { once: true });
    timeout = setTimeout(() => {
      expired = true;
      awaitingRuntimeRecovery = true;
      controller.abort();
      reject(new VisionError('Tracking initialization timed out. Check your connection and reload this page to retry.'));
    }, VISION_LOAD_TIMEOUT_MS);
    void operation.then((pipeline) => {
      if (controller.signal.aborted) { pipeline.close(); return; }
      resolve(pipeline);
    }, reject);
  });
  return result.finally(() => {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
  });
}

async function initialize(signal: AbortSignal, progress: ProgressListener, measurement?: StartupMeasurement): Promise<VisionPipeline> {
  const resource: { face: FaceLandmarker | null; hand: HandLandmarker | null } = { face: null, hand: null };
  const downloads = new AbortController();
  const abortDownloads = (): void => downloads.abort();
  signal.addEventListener('abort', abortDownloads, { once: true });
  try {
    signal.throwIfAborted();
    const downloadMode = measurement?.downloadMode ?? createDownloadMode();
    // Start both requests immediately. Handle early rejection while the other file
    // or SDK is still loading; only model initialization remains serialized.
    const download = async (path: string, label: string) => {
      const started = performance.now();
      try {
        const bytes = await loadModel(path, label, downloads.signal, () => {});
        measurement?.record(label === 'face' ? 'faceDownload' : 'handDownload', started);
        return { bytes };
      }
      catch (error) { return { error }; }
    };
    progress('Downloading face and hand models…');
    const faceDownload = download(coldResourceUrl(ASSET_PATHS.faceModel, downloadMode), 'face');
    const handDownload = download(coldResourceUrl(ASSET_PATHS.handModel, downloadMode), 'hand');
    progress('Preparing the vision runtime…');
    const { FaceLandmarker, HandLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision');
    signal.throwIfAborted();
    const resolved = await FilesetResolver.forVisionTasks(ASSET_PATHS.wasm);
    const versioned = (path: string): string => `${path}${path.includes('?') ? '&' : '?'}v=${VISION_RESOURCE_VERSION}`;
    const files = { ...resolved,
      wasmLoaderPath: versioned(resolved.wasmLoaderPath),
      wasmBinaryPath: versioned(resolved.wasmBinaryPath),
    };
    const filesForAttempt = () => {
      const mode = taskDownloadMode(downloadMode);
      return { ...files, wasmLoaderPath: coldResourceUrl(files.wasmLoaderPath, mode), wasmBinaryPath: coldResourceUrl(files.wasmBinaryPath, mode) };
    };
    signal.throwIfAborted();
    progress('Loading the face model…');
    const faceFile = await faceDownload;
    if ('error' in faceFile) throw faceFile.error;
    const modelAssetBuffer = faceFile.bytes;
    signal.throwIfAborted();
    const options = (delegate: Delegate): FaceLandmarkerOptions => ({
      baseOptions: { modelAssetBuffer, delegate },
      runningMode: 'VIDEO', numFaces: 1,
      outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
    });
    const faceStarted = performance.now();
    const face = await withDelegateFallback('face', (delegate) =>
      FaceLandmarker.createFromOptions(filesForAttempt(), options(delegate)), signal, progress);
    measurement?.record('faceInit', faceStarted);
    measurement?.captureRuntimeRequests();
    resource.face = face.task;
    progress('Loading the hand model…');
    const handFile = await handDownload;
    if ('error' in handFile) throw handFile.error;
    const handBuffer = handFile.bytes;
    const handOptions = (delegate: Delegate): HandLandmarkerOptions => ({
      baseOptions: { modelAssetBuffer: handBuffer, delegate }, runningMode: 'VIDEO', numHands: 2,
    });
    const handStarted = performance.now();
    const hand = await withDelegateFallback('hand', (delegate) =>
      HandLandmarker.createFromOptions(filesForAttempt(), handOptions(delegate)), signal, progress);
    measurement?.record('handInit', handStarted);
    measurement?.captureRuntimeRequests();
    resource.hand = hand.task;
    signal.throwIfAborted();
    return new VisionPipeline(resource.face, resource.hand, { face: face.delegate, hand: hand.delegate }, measurement);
  } catch (error) {
    closeTask(resource.hand);
    closeTask(resource.face);
    if (signal.aborted) throw new DOMException('Tracking initialization canceled.', 'AbortError');
    if (error instanceof VisionError) throw error;
    throw new VisionError('Face and hand tracking could not load. Check your connection and reload to retry the local model and WebAssembly files.', error);
  } finally {
    signal.removeEventListener('abort', abortDownloads);
    downloads.abort();
  }
}

async function loadModel(path: string, label: string, signal: AbortSignal, progress: ProgressListener): Promise<Uint8Array> {
  signal.throwIfAborted();
  progress(`Loading the ${label} model…`);
  try {
    const response = await fetch(path, { signal, redirect: 'error' });
    if (!response.ok) throw new Error(`${label} model: HTTP ${response.status}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    signal.throwIfAborted();
    // These pinned .task bundles have a ZIP header, optionally after two padding bytes.
    const zipAt = (offset: number): boolean => bytes[offset] === 0x50 && bytes[offset + 1] === 0x4b &&
      bytes[offset + 2] === 0x03 && bytes[offset + 3] === 0x04;
    if (bytes.length < 6 || (!zipAt(0) && !zipAt(2))) throw new Error('Invalid task bundle (possibly an HTML fallback).');
    return bytes;
  } catch (error) {
    if (signal.aborted) throw error;
    throw new VisionError(`The ${label} model could not load or is invalid. Check your connection and try again.`, error);
  }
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
    try { task = await create('CPU'); }
    catch (cpuError) {
      signal.throwIfAborted();
      throw new VisionError(`The ${label} model or WebAssembly runtime could not start on GPU or CPU. Reload this page or try another browser.`, cpuError);
    }
  }
  if (signal.aborted) { closeTask(task); signal.throwIfAborted(); }
  return { task, delegate };
}

function closeTask(task: { close(): void } | null): void {
  try { task?.close(); } catch (error) { console.warn('Could not release a vision task.', error); }
}
