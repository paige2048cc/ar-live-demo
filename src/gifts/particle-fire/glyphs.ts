import { headPoint, type HeadPose } from './pose.ts';

const SYMBOLS = ['*', '+', '=', '2', ':', '/', '·', 't'] as const;
const CELL = 28;

export class FireGlyphs {
  private readonly atlas = document.createElement('canvas');

  constructor() {
    this.atlas.width = CELL * SYMBOLS.length;
    this.atlas.height = CELL;
    const ctx = this.atlas.getContext('2d');
    if (!ctx) throw new Error('Particle Fire could not create the character atlas.');
    ctx.font = '22px monospace';
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    SYMBOLS.forEach((symbol, i) => ctx.fillText(symbol, (i + 0.5) * CELL, CELL * 0.54));
  }

  draw(ctx: CanvasRenderingContext2D, pose: HeadPose, time: number, gain: number): void {
    if (gain <= 0.01) return;
    const size = Math.max(5, Math.min(18, pose.scale * 0.079));
    const facing = Math.abs(pose.front.z) / Math.hypot(pose.front.x, pose.front.y, pose.front.z);
    ctx.globalCompositeOperation = 'screen';
    for (let row = -4; row <= 4; row++) {
      const drift = Math.sin(time * 3 + row * 0.48) * 0.08;
      for (let column = -5; column <= 5; column++) {
        const falloff = 1 - (column / 5.7) ** 2 - (row / 5.1) ** 2;
        if (falloff <= 0) continue;
        const x = column * 0.128 + drift;
        const y = row * 0.119 - 0.19;
        const z = 0.32 + 0.86 * Math.sqrt(Math.max(0, 1 - x * x - y * y));
        const point = headPoint(pose, x, y, z);
        const index = (row + 4) * 11 + (column + 5);
        const shimmer = 0.84 + Math.sin(time * 4 + index * 1.36) * 0.15;
        ctx.globalAlpha = gain * (0.25 + facing * 0.75) * falloff ** 1.44 * shimmer;
        ctx.drawImage(this.atlas, index % SYMBOLS.length * CELL, 0, CELL, CELL,
          point.x - size * 0.5, point.y - size * 0.5, size, size);
      }
    }
  }

  dispose(): void { this.atlas.width = this.atlas.height = 0; }
}
