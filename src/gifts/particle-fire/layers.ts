import type { Stage } from '../../shared/stage.ts';
import { FireGlyphs } from './glyphs.ts';
import { PlumeMotion } from './motion.ts';
import { PlumeAtlas } from './plume.ts';
import { headFireEnvelope, headPoint, headSilhouette, type HeadPose } from './pose.ts';

export class HeadFireLayers {
  private readonly atlas = new PlumeAtlas();
  private readonly glyphs = new FireGlyphs();
  private readonly nearMotion = new PlumeMotion();
  private readonly farMotion = new PlumeMotion();
  private readonly rearCanvas = document.createElement('canvas');
  private readonly rearContext: CanvasRenderingContext2D;

  constructor() {
    const context = this.rearCanvas.getContext('2d');
    if (!context) throw new Error('Particle Fire could not create the rear layer.');
    this.rearContext = context;
  }

  draw(ctx: CanvasRenderingContext2D, stage: Stage, pose: HeadPose, timeMs: number, alpha: number, density: number): void {
    const { width, height, angle } = headFireEnvelope(pose);
    const near = headPoint(pose, 0, -0.055, 0.32);
    const far = headPoint(pose, 0, -0.16, -0.75);
    this.nearMotion.update(near, timeMs, pose.scale);
    this.farMotion.update(far, timeMs, pose.scale);
    const roll = timeMs / 1000;
    const gain = alpha * pose.opacity;
    ctx.globalCompositeOperation = 'source-over';

    this.drawRear(ctx, stage, pose, roll, far.x, far.y, width, height, angle, gain, density);

    // The front skin picks up a soft local reflection at the fire roots.
    const shine = ctx.createRadialGradient(near.x, near.y + pose.scale * 0.16, 0,
      near.x, near.y + pose.scale * 0.16, pose.scale * 0.67);
    shine.addColorStop(0, 'rgba(238, 179, 151, 0.27)');
    shine.addColorStop(0.46, 'rgba(222, 145, 124, 0.095)');
    shine.addColorStop(1, 'rgba(222, 145, 124, 0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = gain;
    ctx.fillStyle = shine;
    ctx.fillRect(near.x - pose.scale * 0.7, near.y - pose.scale * 0.55, pose.scale * 1.4, pose.scale * 1.47);

    ctx.globalCompositeOperation = 'source-over';
    this.atlas.draw(ctx, roll, near.x, near.y, width * 0.89, height, angle, gain, this.nearMotion, density);
    this.glyphs.draw(ctx, pose, roll, gain);
  }

  private drawRear(ctx: CanvasRenderingContext2D, stage: Stage, pose: HeadPose, time: number,
    x: number, y: number, width: number, height: number, angle: number, gain: number, density: number): void {
    const canvas = this.rearCanvas;
    const scale = Math.min(1, 370 / stage.width, 780 / stage.height);
    const bufferWidth = Math.max(1, Math.round(stage.width * scale));
    const bufferHeight = Math.max(1, Math.round(stage.height * scale));
    if (canvas.width !== bufferWidth) canvas.width = bufferWidth;
    if (canvas.height !== bufferHeight) canvas.height = bufferHeight;
    const rear = this.rearContext;
    rear.setTransform(bufferWidth / stage.width, 0, 0, bufferHeight / stage.height, 0, 0);
    rear.clearRect(0, 0, stage.width, stage.height);
    rear.globalCompositeOperation = 'source-over';
    this.atlas.draw(rear, time + 0.47, x, y, width * 0.94, height * 1.06, angle, gain * 0.94, this.farMotion, density * 0.63);

    // A feathered skull silhouette occludes the far side with no hard cut at the hair.
    const silhouette = headSilhouette(pose);
    rear.save();
    rear.translate(pose.center.x, pose.center.y);
    rear.rotate(silhouette.angle);
    rear.scale(silhouette.width, silhouette.height);
    const mask = rear.createRadialGradient(0, 0, 0.77, 0, 0, 1.12);
    mask.addColorStop(0, '#000');
    mask.addColorStop(1, '#0000');
    rear.globalCompositeOperation = 'destination-out';
    rear.globalAlpha = 1;
    rear.fillStyle = mask;
    rear.fillRect(-1.13, -1.13, 2.26, 2.26);
    rear.restore();

    ctx.globalAlpha = 1;
    ctx.drawImage(canvas, 0, 0, stage.width, stage.height);
  }

  reset(): void { this.nearMotion.reset(); this.farMotion.reset(); }

  dispose(): void {
    this.reset();
    this.atlas.dispose();
    this.glyphs.dispose();
    this.rearCanvas.width = this.rearCanvas.height = 0;
  }
}
