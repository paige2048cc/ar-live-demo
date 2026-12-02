import { OUTPUT_SIZE } from './config.ts';
import { calculateCrop, normalizedToCropPixel, type CropRegion } from './crop.ts';
import type { PerceptionResult } from './vision.ts';

/** One detached canvas shared by every view. No DOM text or mirroring here. */
export class SceneRenderer {
  readonly canvas = document.createElement('canvas');
  private readonly context: CanvasRenderingContext2D;

  constructor() {
    this.canvas.width = OUTPUT_SIZE.width;
    this.canvas.height = OUTPUT_SIZE.height;
    const context = this.canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas rendering is unavailable. Try another browser.');
    this.context = context;
  }

  draw(video: HTMLVideoElement, perception: PerceptionResult | null = null, showLandmarks = true): CropRegion {
    const crop = calculateCrop(video.videoWidth, video.videoHeight);
    this.context.drawImage(video, crop.x, crop.y, crop.width, crop.height,
      0, 0, this.canvas.width, this.canvas.height);
    if (showLandmarks && perception) {
      const context = this.context;
      context.beginPath();
      for (const face of perception.faceLandmarks) {
        for (const landmark of face) {
          const point = normalizedToCropPixel(landmark, crop, this.canvas);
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
    }
    return crop;
  }

  clear(): void {
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
