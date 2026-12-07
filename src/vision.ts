import { ExpressionBaseline, type ExpressionState } from './shared/expressions.ts';
import type { FaceLandmarker, FaceLandmarkerOptions, HandLandmarker, HandLandmarkerOptions, FilesetResolver, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { ASSET_PATHS, VISION_LOAD_TIMEOUT_MS, VISION_RESOURCE_VERSION } from './config.ts';
import { calculateStage, type Size, type Stage } from './crop.ts';
import { createDownloadMode, coldResourceUrl } from './download-mode.ts';
import type { DownloadMode } from './download-mode.ts';
import type { StartupMeasurement, StartupSnapshot, StartupStage } from './metrics.ts';

export type Delegate = 'GPU' | 'CPU';
export interface TransformationMatrix { readonly rows: number; readonly columns: number; readonly data: readonly number[] }
export interface HandObservation {
  readonly landmarks: readonly NormalizedLandmark[];
  readonly handedness: 'Left' | 'Right' | 'Unknown'; readonly confidence: number;
}
export interface PerceptionResult {
  readonly expressions: ExpressionState;
  readonly stage: Stage; readonly timestampMs: number; readonly startup?: StartupSnapshot | undefined; readonly sourceSize: Size;
  readonly faceLandmarks: readonly (readonly NormalizedLandmark[])[];
  readonly faceBlendshapes: readonly Readonly<Record<string, number>>[];
  readonly facialTransformationMatrixes: readonly TransformationMatrix[];
  readonly hands: readonly HandObservation[];
  readonly timings: { readonly faceMs: number | null; readonly handMs: number | null };
  readonly delegates: { readonly face: Delegate | null; readonly hand: Delegate | null };
  readonly tracking: { readonly face: 'loading' | 'ready' | 'error'; readonly hand: 'waiting' | 'loading' | 'ready' | 'error'; readonly error: string | null };
  readonly faceCount: number; readonly handCount: number; readonly hasFace: boolean;
}
export class VisionError extends Error {
  constructor(message: string, cause?: unknown) { super(message, { cause }); this.name = 'VisionError'; }
}
type ProgressListener = (message: string) => void;
type WasmFiles = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
type PreparedAssets = { face: Uint8Array; files: WasmFiles; timings: { stage: StartupStage; start: number; end: number }[]; started: number };

/** Network preparation only. Never requests camera access or constructs a model. */
export class VisionPreload {
  readonly downloadMode: DownloadMode;
  readonly ready: Promise<PreparedAssets>;
  state: 'loading' | 'ready' | 'error' | 'disposed' = 'loading';
  private readonly abort = new AbortController();
  private readonly urls: string[] = [];

  constructor(search?: string, moduleWorker = false) {
    this.downloadMode = createDownloadMode(search);
    const signal = this.abort.signal, started = performance.now();
    const timings: PreparedAssets['timings'] = [];
    const timed = async <T>(stage: StartupStage, operation: () => Promise<T>): Promise<T> => {
      const start = performance.now(), value = await operation(); timings.push({ stage, start, end: performance.now() }); return value;
    };
    const timeout = setTimeout(() => this.abort.abort(new VisionError('Vision resource downloads timed out. Check your connection and try again.')), VISION_LOAD_TIMEOUT_MS);
    this.ready = (async () => {
      // Fetch face immediately; resolver selects the correct installed-version wasm files.
      const facePromise = timed('faceDownload', () => loadModel(coldResourceUrl(ASSET_PATHS.faceModel, this.downloadMode), 'face', signal));
      const runtimePromise = (async () => {
        const { FilesetResolver } = await import('@mediapipe/tasks-vision');
        signal.throwIfAborted();
        const resolved = await FilesetResolver.forVisionTasks(ASSET_PATHS.wasm);
        const versioned = (path: string) => coldResourceUrl(`${path}${path.includes('?') ? '&' : '?'}v=${VISION_RESOURCE_VERSION}`, this.downloadMode);
        const [loader, binary] = await Promise.all([
          timed('wasmLoaderDownload', () => fetchBytes(versioned(resolved.wasmLoaderPath), signal)),
          timed('wasmDownload', () => fetchBytes(versioned(resolved.wasmBinaryPath), signal)),
        ]);
        signal.throwIfAborted();
        // Give the SDK in-memory copies of the same self-hosted bytes. No second network
        // download is necessary, including with Disable cache/cold mode enabled.
        const objectUrl = (bytes: Uint8Array, type: string, suffix = ''): string => {
          const url = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>, suffix], { type })); this.urls.push(url); return url;
        };
        return { ...resolved, wasmLoaderPath: objectUrl(loader, 'application/javascript',
          moduleWorker ? '\nexport { ModuleFactory };\n' : ''), wasmBinaryPath: objectUrl(binary, 'application/wasm') };
      })();
      const [face, files] = await Promise.all([facePromise, runtimePromise]);
      signal.throwIfAborted(); this.state = 'ready'; return { face, files, timings, started };
    })().catch(error => {
      if (this.state !== 'disposed') this.state = 'error';
      this.abort.abort(); this.releaseUrls();
      throw error instanceof VisionError ? error : new VisionError('Face tracking resources could not load. Check your connection, stop the camera and try again.', error);
    }).finally(() => clearTimeout(timeout));
    // Page-open downloads may fail before any Start click subscribes.
    void this.ready.catch(() => {});
  }
  private releaseUrls(): void { for (const url of this.urls.splice(0)) URL.revokeObjectURL(url); }
  dispose(): void { this.state = 'disposed'; this.abort.abort(); this.releaseUrls(); }
}
export function preloadVisionResources(): VisionPreload { return new VisionPreload(); }

export function waitingPerception(video: HTMLVideoElement, timestampMs: number, measurement?: StartupMeasurement, error: string | null = null, stage = calculateStage({ width: video.videoWidth, height: video.videoHeight }, { width: video.videoWidth, height: video.videoHeight })): PerceptionResult {
  return { stage, timestampMs, sourceSize: { width: video.videoWidth, height: video.videoHeight }, startup: measurement?.snapshot(),
    expressions: {raw: {}, baseline: {}, relative: {}, calibrated: false},
    faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [], hands: [], timings: { faceMs: null, handMs: null },
    delegates: { face: null, hand: null }, tracking: { face: error ? 'error' : 'loading', hand: 'waiting', error }, faceCount: 0, handCount: 0, hasFace: false };
}

/** Original full-video input. Hands are attached later; rendering never calls a model. */
export class VisionPipeline {
  private readonly expressionBaseline = new ExpressionBaseline();
  private readonly face: FaceLandmarker;
  private hand: HandLandmarker | null;
  private currentDelegates: PerceptionResult['delegates'];
  private readonly measurement: StartupMeasurement | undefined;
  private readonly handLoader: ((signal: AbortSignal, progress: ProgressListener) => Promise<{ task: HandLandmarker; delegate: Delegate }>) | undefined;
  private readonly releaseAssets: (() => void) | undefined;
  private handPromise: Promise<void> | null = null;
  private handState: PerceptionResult['tracking']['hand'];
  private handError: string | null = null;
  private lastTimestampMs = -1;
  private closed = false;
  private firstFace = true;
  private firstHand = true;

  constructor(face: FaceLandmarker, hand: HandLandmarker | null, delegates: PerceptionResult['delegates'], measurement?: StartupMeasurement,
    handLoader?: VisionPipeline['handLoader'], releaseAssets?: () => void) {
    this.face = face; this.hand = hand; this.currentDelegates = delegates; this.measurement = measurement;
    this.handLoader = handLoader; this.releaseAssets = releaseAssets; this.handState = hand ? 'ready' : 'waiting';
  }
  get delegates(): PerceptionResult['delegates'] { return this.currentDelegates; }

  loadHands(signal: AbortSignal, progress: ProgressListener): Promise<void> {
    if (this.hand) return Promise.resolve();
    if (this.handPromise) return this.handPromise;
    if (this.closed || !this.handLoader) return Promise.reject(new VisionError('Hand tracking is unavailable. Restart the camera.'));
    this.handState = 'loading';
    this.handPromise = this.handLoader(signal, progress).then(({ task, delegate }) => {
      if (this.closed || signal.aborted) { closeTask(task); throw new DOMException('Tracking canceled.', 'AbortError'); }
      this.hand = task; this.currentDelegates = { ...this.currentDelegates, hand: delegate }; this.handState = 'ready';
    }).catch(error => {
      if (!this.closed && !signal.aborted) {
        this.handState = 'error'; this.handError = error instanceof Error ? error.message : 'Hand tracking could not load. Restart the camera to retry.';
        this.measurement?.finish('failed');
      }
      throw error;
    });
    return this.handPromise;
  }

  detect(video: HTMLVideoElement, timestampMs: number, stage = calculateStage({ width: video.videoWidth, height: video.videoHeight }, { width: video.videoWidth, height: video.videoHeight })): PerceptionResult {
    return this.detectSource(video, timestampMs, stage);
  }

  detectSource(frame: HTMLVideoElement | ImageBitmap, timestampMs: number, stage: Stage): PerceptionResult {
    if (this.closed) throw new VisionError('Tracking has stopped. Start the camera again.');
    if (!Number.isFinite(timestampMs)) throw new VisionError('The video frame timestamp is invalid.');
    const timestamp = Math.max(timestampMs, this.lastTimestampMs + 1); this.lastTimestampMs = timestamp;
    const started = performance.now();
    let result;
    try { result = this.face.detectForVideo(frame, timestamp); }
    catch (error) { throw new VisionError('Face tracking could not process this frame. Stop and start the camera to retry.', error); }
    const faceEnded = performance.now(), faceMs = faceEnded - started;
    const handStarted = performance.now();
    let handResult;
    try { handResult = this.hand?.detectForVideo(frame, timestamp); }
    catch (error) { throw new VisionError('Hand tracking could not process this frame. Stop and start the camera to retry.', error); }
    const ended = performance.now(), handMs = this.hand ? ended - handStarted : null;
    if (this.firstFace) {
      this.firstFace = false; this.measurement?.record('firstFaceInference', started, faceEnded);
      this.measurement?.record('firstFrameInference', started, this.hand ? ended : faceEnded);
      this.measurement?.mark('faceReady', faceEnded); this.measurement?.captureRuntimeRequests(); this.measurement?.logReport();
    }
    if (this.hand && this.firstHand) {
      this.firstHand = false; this.measurement?.record('firstHandInference', handStarted, ended);
      this.measurement?.mark('handReady', ended); this.measurement?.captureRuntimeRequests(); this.measurement?.logReport();
    }
    const hands: HandObservation[] = (handResult?.landmarks ?? []).map((landmarks, index) => {
      const category = handResult?.handedness[index]?.[0], label = category?.categoryName;
      return { landmarks, handedness: label === 'Left' || label === 'Right' ? label : 'Unknown', confidence: category?.score ?? 0 };
    });
    const faceCount = result.faceLandmarks.length;
    const faceBlendshapes = result.faceBlendshapes.map(({ categories }) => Object.fromEntries(categories.map(({ categoryName, score }) => [categoryName, score])));
    return { stage, timestampMs: timestamp, startup: this.measurement?.snapshot(), sourceSize: { width: stage.crop.sourceWidth, height: stage.crop.sourceHeight },
      faceLandmarks: result.faceLandmarks, faceBlendshapes,
      expressions: this.expressionBaseline.update(faceCount ? faceBlendshapes[0] : undefined, timestamp),
      facialTransformationMatrixes: result.facialTransformationMatrixes.map(matrix => ({ rows: matrix.rows, columns: matrix.columns, data: [...matrix.data] })),
      hands, timings: { faceMs, handMs }, delegates: this.delegates, tracking: { face: 'ready', hand: this.handState, error: this.handError },
      faceCount, handCount: hands.length, hasFace: faceCount > 0 };
  }
  close(): void { if (this.closed) return; this.closed = true; closeTask(this.hand); closeTask(this.face); this.releaseAssets?.(); }
}

let initializationTail: Promise<void> = Promise.resolve();
let awaitingRuntimeRecovery = false;
/** Global SDK loader remains serialized across stages, aborts and retries. */
function queuedInitialization<T>(signal: AbortSignal, operation: (signal: AbortSignal) => Promise<T>, release: (value: T) => void): Promise<T> {
  if (signal.aborted) return Promise.reject(new DOMException('Tracking initialization canceled.', 'AbortError'));
  if (awaitingRuntimeRecovery) return Promise.reject(new VisionError('The vision runtime is still resetting. Reload this page before trying again.'));
  const controller = new AbortController(); let expired = false;
  const operationPromise = initializationTail.then(() => { controller.signal.throwIfAborted(); return operation(controller.signal); });
  initializationTail = operationPromise.then(() => {}, () => {});
  void operationPromise.then(() => { if (expired) awaitingRuntimeRecovery = false; }, () => { if (expired) awaitingRuntimeRecovery = false; });
  let abort: () => void, timeout: ReturnType<typeof setTimeout>;
  const result = new Promise<T>((resolve, reject) => {
    abort = () => { controller.abort(); reject(new DOMException('Tracking initialization canceled.', 'AbortError')); };
    signal.addEventListener('abort', abort, { once: true });
    timeout = setTimeout(() => {
      expired = true; awaitingRuntimeRecovery = true; controller.abort();
      reject(new VisionError('Tracking initialization timed out. Reload this page to retry.'));
    }, VISION_LOAD_TIMEOUT_MS);
    void operationPromise.then(value => { if (controller.signal.aborted) release(value); else resolve(value); }, reject);
  });
  return result.finally(() => { clearTimeout(timeout); signal.removeEventListener('abort', abort); });
}

/** Start the network request while face tracking is being initialized. */
export function preloadHandModel(preload: VisionPreload, signal: AbortSignal, measurement?: StartupMeasurement): Promise<Uint8Array> {
  const started = performance.now();
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, VISION_LOAD_TIMEOUT_MS);
  const result = loadModel(coldResourceUrl(ASSET_PATHS.handModel, measurement?.downloadMode ?? preload.downloadMode), 'hand', controller.signal)
    .then(buffer => { measurement?.record('handDownload', started); return buffer; })
    .finally(() => { clearTimeout(timeout); signal.removeEventListener('abort', abort); });
  // The download may fail before the hand loader can subscribe.
  void result.catch(() => {});
  return result;
}

/** Resolves with face tracking; hand task initialization remains a later stage. */
export async function createVisionPipeline(signal: AbortSignal, progress: ProgressListener, measurement?: StartupMeasurement, prepared?: VisionPreload, preparedHand?: Promise<Uint8Array>): Promise<VisionPipeline> {
  if (signal.aborted) throw new DOMException('Tracking initialization canceled.', 'AbortError');
  if (awaitingRuntimeRecovery) throw new VisionError('The vision runtime is still resetting. Reload this page before trying again.');
  const preload = prepared ?? preloadVisionResources();
  try {
    return await queuedInitialization(signal, async initSignal => {
      const assets = await preload.ready; initSignal.throwIfAborted();
      measurement?.includePreload(assets.started);
      for (const span of assets.timings) measurement?.record(span.stage, span.start, span.end);
      const { FaceLandmarker } = await import('@mediapipe/tasks-vision');
      const options = (delegate: Delegate): FaceLandmarkerOptions => ({ baseOptions: { modelAssetBuffer: assets.face, delegate }, runningMode: 'VIDEO', numFaces: 1,
        outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
      const started = performance.now();
      const face = await withDelegateFallback('face', delegate => FaceLandmarker.createFromOptions(assets.files, options(delegate)), initSignal, progress);
      measurement?.record('faceInit', started); measurement?.captureRuntimeRequests();
      return new VisionPipeline(face.task, null, { face: face.delegate, hand: null }, measurement,
        (handSignal, handProgress) => queuedInitialization(handSignal, async innerSignal => {
          handProgress('Downloading the hand model…');
          const download = () => preloadHandModel(preload, innerSignal, measurement);
          const prefetched = preparedHand;
          preparedHand = undefined;
          const buffer = await (prefetched ? prefetched.catch(() => {
            innerSignal.throwIfAborted();
            return download();
          }) : download());
          innerSignal.throwIfAborted();
          const { HandLandmarker } = await import('@mediapipe/tasks-vision');
          const handOptions = (delegate: Delegate): HandLandmarkerOptions => ({ baseOptions: { modelAssetBuffer: buffer, delegate }, runningMode: 'VIDEO', numHands: 2 });
          const handStarted = performance.now();
          const hand = await withDelegateFallback('hand', delegate => HandLandmarker.createFromOptions(assets.files, handOptions(delegate)), innerSignal, handProgress);
          measurement?.record('handInit', handStarted); measurement?.captureRuntimeRequests(); return hand;
        }, value => closeTask(value.task)), prepared ? undefined : () => preload.dispose());
    }, pipeline => pipeline.close());
  } catch (error) {
    if (!prepared) preload.dispose();
    throw error instanceof VisionError || signal.aborted ? error : new VisionError('Face tracking could not load. Stop the camera and try again.', error);
  }
}
async function fetchBytes(path: string, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  signal.throwIfAborted(); const response = await fetch(path, { signal, redirect: 'error' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer()); signal.throwIfAborted(); return bytes;
}
async function loadModel(path: string, label: string, signal: AbortSignal): Promise<Uint8Array> {
  try {
    const bytes = await fetchBytes(path, signal);
    const zipAt = (offset: number) => bytes[offset] === 0x50 && bytes[offset + 1] === 0x4b && bytes[offset + 2] === 0x03 && bytes[offset + 3] === 0x04;
    if (bytes.length < 6 || (!zipAt(0) && !zipAt(2))) throw new Error('Invalid task bundle.'); return bytes;
  } catch (error) { if (signal.aborted) throw error; throw new VisionError(`The ${label} model could not load or is invalid. Check your connection and try again.`, error); }
}
async function withDelegateFallback<T extends { close(): void }>(label: string, create: (delegate: Delegate) => Promise<T>, signal: AbortSignal,
  progress: ProgressListener): Promise<{ task: T; delegate: Delegate }> {
  signal.throwIfAborted(); let delegate: Delegate = 'GPU', task: T;
  progress(`Starting ${label} tracking on GPU…`);
  try { task = await create('GPU'); }
  catch (error) {
    signal.throwIfAborted(); console.info(`GPU ${label} tracking unavailable; trying CPU.`, error); delegate = 'CPU';
    progress(`GPU unavailable. Starting ${label} tracking on CPU…`);
    try { task = await create('CPU'); }
    catch (cpuError) { signal.throwIfAborted(); throw new VisionError(`The ${label} model or WebAssembly runtime could not start on GPU or CPU. Reload this page or try another browser.`, cpuError); }
  }
  if (signal.aborted) { closeTask(task); signal.throwIfAborted(); } return { task, delegate };
}
function closeTask(task: { close(): void } | null): void { try { task?.close(); } catch (error) { console.warn('Could not release a vision task.', error); } }
