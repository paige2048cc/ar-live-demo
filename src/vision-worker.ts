import type { Stage } from './crop.ts';
import { createVisionPipeline, preloadHandModel, VisionPreload, type PerceptionResult, type VisionPipeline } from './vision.ts';

export type VisionWorkerRequest = { type: 'start'; search: string } |
  { type: 'frame'; bitmap: ImageBitmap; timestamp: number; stage: Stage };
export type VisionWorkerResponse = { type: 'initialized' } |
  { type: 'result'; perception: PerceptionResult } | { type: 'error'; message: string };

// MediaPipe calls this hook when importScripts is unavailable in a module worker.
Object.assign(self, {
  custom_dbg: console.warn.bind(console),
  import: async (url: string) => {
    const { ModuleFactory } = await import(/* @vite-ignore */ url);
    Object.assign(self, { ModuleFactory });
  },
});

let pipeline: VisionPipeline | undefined;
const owner = new AbortController();
const send = (response: VisionWorkerResponse) => self.postMessage(response);

self.onmessage = async ({ data }: MessageEvent<VisionWorkerRequest>) => {
  try {
    if (data.type === 'start') {
      const assets = new VisionPreload(data.search, true);
      try {
        const hands = preloadHandModel(assets, owner.signal);
        pipeline = await createVisionPipeline(owner.signal, () => {}, undefined, assets, hands);
        await pipeline.loadHands(owner.signal, () => {});
        send({ type: 'initialized' });
      } finally {
        assets.dispose();
      }
    } else {
      try {
        if (!pipeline) throw new Error('Worker vision pipeline has not initialized.');
        send({ type: 'result', perception: pipeline.detectSource(data.bitmap, data.timestamp, data.stage) });
      } finally {
        data.bitmap.close();
      }
    }
  } catch (error) {
    pipeline?.close();
    const message = error instanceof Error ? error.message : String(error);
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : '';
    send({ type: 'error', message: cause ? `${message} (${cause})` : message });
  }
};
