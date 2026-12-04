const WIDTH = 88;
const HEIGHT = 108;
const FRAMES = 16;
const COLUMNS = 4;
const TAU = Math.PI * 2;

function smoothstep(low: number, high: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

/** A compact loop of translucent flame density. Draws are two cached sprites, not per-frame noise. */
export class PlumeAtlas {
  private readonly canvas = document.createElement('canvas');

  constructor() {
    this.canvas.width = COLUMNS * WIDTH;
    this.canvas.height = Math.ceil(FRAMES / COLUMNS) * HEIGHT;
    const context = this.canvas.getContext('2d');
    if (!context) throw new Error('Particle Fire could not create its plume texture.');
    const image = context.createImageData(WIDTH, HEIGHT);
    const pixels = image.data;
    for (let frame = 0; frame < FRAMES; frame++) {
      const phase = frame / FRAMES * TAU;
      for (let y = 0; y < HEIGHT; y++) {
        const rise = 1 - y / (HEIGHT - 1);
        const bend = Math.sin(rise * 7.5 - phase) * (0.06 + 0.18 * rise)
          + Math.sin(rise * 13 + phase) * 0.07 * rise;
        const spread = 0.67 - rise * 0.35;
        const heightFade = smoothstep(0.01, 0.24, rise) * (1 - smoothstep(0.56, 1, rise));
        for (let x = 0; x < WIDTH; x++) {
          const u = 2 * x / (WIDTH - 1) - 1;
          const d = (u - bend) / spread;
          const warp = Math.sin(d * 4.8 + rise * 15 - phase) * 0.22;
          const folds = 0.55 + 0.27 * Math.sin(d * 7.7 + rise * 10 + warp - phase)
            + 0.18 * Math.cos(d * 11.5 - rise * 21 + phase * 2);
          const envelope = Math.exp(-2.15 * d * d) * heightFade
            * (1 - smoothstep(0.75, 1, Math.abs(u)));
          const density = envelope * (0.42 + 0.63 * folds);
          const hot = smoothstep(0.08, 0.69, density);
          const warm = smoothstep(0.14, 0.62, rise + d * 0.15) * (1 - hot);

          const i = (y * WIDTH + x) * 4;
          pixels[i] = 70 + 175 * hot + 151 * warm;
          pixels[i + 1] = 153 + 95 * hot - 37 * warm;
          pixels[i + 2] = 219 - 99 * hot - 113 * warm;
          pixels[i + 3] = 255 * Math.min(0.94, density * 1.2);
        }
      }
      context.putImageData(image, frame % COLUMNS * WIDTH, Math.floor(frame / COLUMNS) * HEIGHT);
    }
  }

  draw(ctx: CanvasRenderingContext2D, time: number, x: number, y: number,
    width: number, height: number, opacity: number): void {
    if (opacity <= 0.01) return;
    const frame = (time * 10 % FRAMES + FRAMES) % FRAMES;
    const first = Math.floor(frame);
    const fraction = frame - first;
    ctx.globalAlpha = opacity * (1 - fraction);
    this.drawFrame(ctx, first, x, y, width, height);
    if (fraction > 0.02) {
      ctx.globalAlpha = opacity * fraction;
      this.drawFrame(ctx, (first + 1) % FRAMES, x, y, width, height);
    }
  }

  private drawFrame(ctx: CanvasRenderingContext2D, frame: number, x: number, y: number,
    width: number, height: number): void {
    ctx.drawImage(this.canvas, frame % COLUMNS * WIDTH, Math.floor(frame / COLUMNS) * HEIGHT,
      WIDTH, HEIGHT, x - width / 2, y - height / 2, width, height);
  }

  dispose(): void { this.canvas.width = this.canvas.height = 0; }
}
