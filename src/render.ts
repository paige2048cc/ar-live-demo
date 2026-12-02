import { OUTPUT_SIZE } from './config.ts';
import { calculateCrop, type CropRegion } from './crop.ts';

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

  draw(video: HTMLVideoElement): CropRegion {
    const crop = calculateCrop(video.videoWidth, video.videoHeight);
    this.context.drawImage(video, crop.x, crop.y, crop.width, crop.height,
      0, 0, this.canvas.width, this.canvas.height);
    return crop;
  }

  clear(): void {
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
