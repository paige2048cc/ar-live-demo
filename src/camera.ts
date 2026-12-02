import { CAMERA_READY_TIMEOUT_MS, CAMERA_RESOLUTION } from './config.ts';

export type CameraErrorCode = 'insecure' | 'unsupported' | 'denied' | 'blocked' | 'missing' | 'busy' |
  'constraints' | 'timeout' | 'interrupted' | 'stalled' | 'inactive' | 'unknown';

const messages: Record<CameraErrorCode, string> = {
  insecure: 'Camera access requires HTTPS. Open the secure version of this page.',
  unsupported: 'This browser cannot access a camera. Try a current version of Safari or Chrome.',
  denied: 'Camera access was denied. Allow camera access in your browser settings, then try again.',
  blocked: 'Camera access is disabled for this page. Open this page directly in Safari or Chrome and check your browser permissions.',
  missing: 'No camera was found. Connect a camera and try again.',
  busy: 'The camera could not be opened. Close other apps using it and try again.',
  constraints: 'The camera could not use these settings. Try another camera or browser.',
  timeout: 'The camera did not deliver a frame. Check your camera and try again.',
  interrupted: 'The camera connection was interrupted. Start the camera again to reconnect.',
  stalled: 'The camera stopped delivering frames. Check your camera, then start it again.',
  inactive: 'This page is not active. Return to this browser tab and try again.',
  unknown: 'The camera could not start. Check your device and browser settings, then try again.',
};

export class CameraError extends Error {
  readonly code: CameraErrorCode;
  constructor(code: CameraErrorCode) {
    super(messages[code]);
    this.name = 'CameraError';
    this.code = code;
  }
}

export function toCameraError(error: unknown): CameraError {
  if (error instanceof CameraError) return error;
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : '';
  switch (name) {
    case 'NotAllowedError': case 'PermissionDeniedError':
      return new CameraError('denied');
    case 'SecurityError': return new CameraError('blocked');
    case 'InvalidStateError': return new CameraError('inactive');
    case 'NotSupportedError': return new CameraError('unsupported');
    case 'NotFoundError': case 'DevicesNotFoundError': return new CameraError('missing');
    case 'NotReadableError': case 'TrackStartError': case 'AbortError':
      return new CameraError('busy');
    case 'OverconstrainedError': return new CameraError('constraints');
    default: return new CameraError('unknown');
  }
}

/** Safe preflight: checks capabilities without asking for device permissions. */
export function getCameraAvailabilityError(): CameraError | null {
  if (!window.isSecureContext) return new CameraError('insecure');
  if (!navigator.mediaDevices?.getUserMedia) return new CameraError('unsupported');
  return null;
}

export function stopCamera(video: HTMLVideoElement, stream: MediaStream | null): void {
  for (const track of stream?.getTracks() ?? []) {
    try { track.stop(); } catch (error) { console.warn('Could not release a camera track.', error); }
  }
  if (stream && video.srcObject === stream) {
    try { video.pause(); } catch (error) { console.warn('Could not pause the source video.', error); }
    video.srcObject = null;
  }
}

function waitForFrame(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = (): void => {
      video.removeEventListener('loadeddata', check);
      video.removeEventListener('canplay', check);
      video.removeEventListener('resize', check);
      video.removeEventListener('error', failed);
      signal.removeEventListener('abort', aborted);
    };
    const check = (): void => {
      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        cleanup(); resolve();
      }
    };
    const failed = (): void => { cleanup(); reject(new CameraError('unknown')); };
    const aborted = (): void => { cleanup(); reject(new DOMException('Camera start canceled.', 'AbortError')); };
    video.addEventListener('loadeddata', check);
    video.addEventListener('canplay', check);
    video.addEventListener('resize', check);
    video.addEventListener('error', failed);
    signal.addEventListener('abort', aborted, { once: true });
    if (signal.aborted) aborted(); else check();
  });
}

/** Call only from a user click; detection will always receive this full video. */
export async function startCamera(video: HTMLVideoElement, signal: AbortSignal): Promise<MediaStream> {
  const unavailable = getCameraAvailabilityError();
  if (unavailable) throw unavailable;
  signal.throwIfAborted();
  video.muted = true;
  video.defaultMuted = true;
  video.playsInline = true;
  video.autoplay = true;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('autoplay', '');

  let stream: MediaStream | null = null;
  const readiness = new AbortController();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const abort = (): void => { readiness.abort(); stopCamera(video, stream); };
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: CAMERA_RESOLUTION.width },
        height: { ideal: CAMERA_RESOLUTION.height },
      },
    });
    // getUserMedia itself cannot be canceled; release a late permission result.
    signal.throwIfAborted();
    video.srcObject = stream;
    signal.addEventListener('abort', abort, { once: true });
    // Bound both first-frame readiness and play(): either promise can stall independently.
    const ready = Promise.all([waitForFrame(video, readiness.signal), Promise.resolve().then(() => video.play())]);
    await Promise.race([ready, new Promise<never>((_, reject) => {
      timeout = setTimeout(() => reject(new CameraError('timeout')), CAMERA_READY_TIMEOUT_MS);
      readiness.signal.addEventListener('abort', () => reject(new DOMException('Camera start canceled.', 'AbortError')), { once: true });
    })]);
    signal.throwIfAborted();
    return stream;
  } catch (error) {
    stopCamera(video, stream);
    if (signal.aborted) throw new DOMException('Camera start canceled.', 'AbortError');
    throw toCameraError(error);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', abort);
    readiness.abort();
  }
}
