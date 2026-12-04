import { RENDER_WIDTH } from './config.ts';
import { calculateStage, normalizedToStagePixel, type Size, type CropRegion } from './crop.ts';
import type { PerceptionResult } from './vision.ts';

// MediaPipe's 21-point hand topology. Every endpoint uses the crop conversion.
const HAND_EDGES: readonly (readonly [number, number])[] = [
  [0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];

/** One detached canvas shared by every view. No DOM text or mirroring here. */
export class SceneRenderer {
  readonly canvas = document.createElement('canvas');
  private readonly context: CanvasRenderingContext2D;

  constructor() {
    const context = this.canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas rendering is unavailable. Try another browser.');
    this.context = context;
  }

  get drawingContext(): CanvasRenderingContext2D { return this.context; }

  draw(video: HTMLVideoElement, viewport: Size, perception: PerceptionResult | null = null, showLandmarks = true): CropRegion {
    const stage = perception?.stage ?? calculateStage({ width: video.videoWidth, height: video.videoHeight }, viewport);
    const crop = stage.crop;
    const height = Math.max(1, Math.round(RENDER_WIDTH * stage.height / stage.width));
    if (this.canvas.width !== RENDER_WIDTH) this.canvas.width = RENDER_WIDTH;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.context.setTransform(this.canvas.width / stage.width, 0, 0, this.canvas.height / stage.height, 0, 0);
    this.context.drawImage(video, crop.x, crop.y, crop.width, crop.height,
      0, 0, stage.width, stage.height);
    if (showLandmarks && perception) {
      const context = this.context;
      context.beginPath();
      for (const face of perception.faceLandmarks) {
        for (const landmark of face) {
          const point = normalizedToStagePixel(landmark, stage);
          if (!point) continue;
          context.moveTo(point.x + 1.7, point.y);
          context.arc(point.x, point.y, 1.7, 0, Math.PI * 2);
        }
      }
      context.fillStyle = 'oklch(0.9 0.14 165)';
      context.strokeStyle = 'oklch(0.22 0.04 165)';
      context.lineWidth = 0.65;
      context.fill();
      context.stroke();
      for (const hand of perception.hands) {
        const points = hand.landmarks.map((point) => normalizedToStagePixel(point, stage));
        const color = hand.handedness === 'Left' ? 'oklch(0.8 0.16 45)' :
          hand.handedness === 'Right' ? 'oklch(0.78 0.14 245)' : 'oklch(0.9 0 0)';
        context.beginPath();
        for (const [start, end] of HAND_EDGES) {
          const a = points[start], b = points[end];
          if (!a || !b) continue;
          context.moveTo(a.x, a.y); context.lineTo(b.x, b.y);
        }
        context.strokeStyle = color;
        context.lineWidth = 2;
        context.stroke();
        context.beginPath();
        for (const point of points) {
          if (!point) continue;
          context.moveTo(point.x + 3.5, point.y);
          context.arc(point.x, point.y, 3.5, 0, Math.PI * 2);
        }
        context.fillStyle = color;
        context.strokeStyle = 'oklch(0.2 0 0)';
        context.lineWidth = 0.9;
        context.fill(); context.stroke();
      }
    }
    return crop;
  }

  clear(): void {
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
