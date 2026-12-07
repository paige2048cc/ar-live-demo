import type { Stage } from './crop.ts';
import { VISION_LOAD_TIMEOUT_MS } from './config.ts';
import type { VisionWorkerRequest, VisionWorkerResponse } from './vision-worker.ts';
import type { PerceptionResult } from './vision.ts';

export class WorkerTracking {
  private readonly worker = new Worker(new URL('./vision-worker.ts', import.meta.url), { type: 'module' });
  private timeout = 0;
  private busy = false;
  private initialized = false;
  private closed = false;
  latest: PerceptionResult | null = null;

  constructor(search: string, onFailure: (error: string) => void) {
    const fail = (message: string): void => {
      if (this.closed) return;
      this.close();
      onFailure(message);
    };
    this.worker.onerror = event => fail(event.message || 'Tracking worker failed.');
    this.worker.onmessage = ({ data }: MessageEvent<VisionWorkerResponse>) => {
      if (data.type === 'error') { fail(data.message); return; }
      if (data.type === 'initialized') {
        this.initialized = true;
      } else {
        this.latest = data.perception;
        this.busy = false;
      }
      window.clearTimeout(this.timeout);
    };
    this.fail = fail;
    this.timeout = window.setTimeout(() => fail('Tracking worker initialization timed out.'), VISION_LOAD_TIMEOUT_MS);
    this.send({ type: 'start', search });
  }

  private readonly fail: (message: string) => void;

  private send(message: VisionWorkerRequest, transfer: Transferable[] = []): void {
    this.worker.postMessage(message, transfer);
  }

  submit(video: HTMLVideoElement, timestamp: number, stage: Stage): void {
    if (!this.initialized || this.closed || this.busy) return;
    this.busy = true;
    this.timeout = window.setTimeout(() => this.fail('Tracking worker frame timed out.'), VISION_LOAD_TIMEOUT_MS);
    void createImageBitmap(video).then(bitmap => {
      if (this.closed) { bitmap.close(); return; }
      try { this.send({ type: 'frame', bitmap, timestamp, stage }, [bitmap]); }
      catch (error) { bitmap.close(); throw error; }
    }).catch(error => this.fail(error instanceof Error ? error.message : String(error)));
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    window.clearTimeout(this.timeout);
    this.worker.terminate();
  }
}
