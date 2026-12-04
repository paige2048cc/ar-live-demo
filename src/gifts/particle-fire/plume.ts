const WIDTH = 120;
const HEIGHT = 152;
const FRAMES = 24;
const COLUMNS = 6;
const TAU = Math.PI * 2;

function smoothstep(low: number, high: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

function bell(x: number, y: number, width: number, height: number): number {
  return Math.exp(-((x / width) ** 2 + (y / height) ** 2));
}

/** A single connected density field with a broad root and a thinner rising wake.
 * Every part shares the same low-frequency deformation and upward-moving heat.
 */
export class PlumeAtlas {
  private readonly canvas = document.createElement('canvas');
  private readonly blend = document.createElement('canvas');
  private readonly blendContext: CanvasRenderingContext2D;

  constructor() {
    this.canvas.width = COLUMNS * WIDTH;
    this.canvas.height = Math.ceil(FRAMES / COLUMNS) * HEIGHT;
    this.blend.width = WIDTH;
    this.blend.height = HEIGHT;
    const context = this.canvas.getContext('2d');
    const blendContext = this.blend.getContext('2d');
    if (!context || !blendContext) throw new Error('Particle Fire could not create its plume texture.');
    this.blendContext = blendContext;
    blendContext.globalCompositeOperation = 'lighter';
    const image = context.createImageData(WIDTH, HEIGHT);
    const pixels = image.data;

    for (let frame = 0; frame < FRAMES; frame++) {
      const phase = frame / FRAMES * TAU;
      for (let row = 0; row < HEIGHT; row++) {
        const y = row / (HEIGHT - 1) * 2 - 1;
        const lift = (1 - y) / 2;
        // A bend travels up the whole plume, with the base staying comparatively anchored.
        const lean = lift * (0.20 * Math.sin(phase + y * 4.3) + 0.08 * Math.sin(phase * 2 + y * 6));
        const pulse = 1 + 0.09 * Math.sin(phase + y * 4);
        for (let column = 0; column < WIDTH; column++) {
          const x = column / (WIDTH - 1) * 2 - 1;
          const u = (x - lean + 0.12 * y) / pulse;
          const v = y + 0.065 * Math.cos(phase + x * 5 + y * 3);
          const roll = 1 + 0.18 * Math.sin(v * 10 + u * 3 + phase)
            + 0.10 * Math.cos(v * 17 - u * 7 + phase * 2);
          const base = bell(u - 0.07, v - 0.37, 0.49, 0.31);
          const bridge = bell(u + 0.08, v + 0.03, 0.39, 0.49);
          const wake = bell(u + 0.16, v + 0.56, 0.36, 0.30);
          const boundary = (1 - smoothstep(0.72, 0.99, Math.abs(x)))
            * (1 - smoothstep(0.72, 0.99, Math.abs(y)));
          const field = (base * 0.83 + bridge * 0.62 + wake * 0.24) * roll * boundary;
          const core = smoothstep(0.25, 1.15, field);
          const warmth = smoothstep(-0.14, 0.52, v - u * 0.61) * (1 - core * 0.8);
          const grain = ((column * 127 + row * 313 + (column * row % 173) * 61) % 251) / 250;
          const spark = smoothstep(0.958, 1, grain) * smoothstep(0.05, 0.48, field) * 0.25;
          const i = (row * WIDTH + column) * 4;
          // Blue haze gives way to warm copper around a yellow-green body.
          pixels[i] = 61 + 145 * core + 144 * warmth + spark * 95;
          pixels[i + 1] = 124 + 126 * core + 16 * warmth + spark * 95;
          pixels[i + 2] = 209 - 112 * core - 102 * warmth + spark * 110;
          pixels[i + 3] = Math.min(225, (field ** 0.87 + spark) * 179);
        }
      }
      context.putImageData(image, frame % COLUMNS * WIDTH, Math.floor(frame / COLUMNS) * HEIGHT);
    }
  }

  draw(ctx: CanvasRenderingContext2D, time: number, x: number, y: number,
    width: number, height: number, angle: number, opacity: number): void {
    if (opacity <= 0.01) return;
    const frame = time * 12 % FRAMES;
    const first = Math.floor(frame);
    const fraction = frame - first;
    // Blend premultiplied pixels before compositing onto the camera so frame
    // interpolation doesn't briefly dim the middle of the fire.
    const blend = this.blendContext;
    blend.clearRect(0, 0, WIDTH, HEIGHT);
    blend.globalAlpha = 1 - fraction;
    this.drawFrame(first);
    if (fraction > 0) {
      blend.globalAlpha = fraction;
      this.drawFrame((first + 1) % FRAMES);
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = opacity;
    ctx.drawImage(this.blend, -width / 2, -height / 2, width, height);
    ctx.restore();
  }

  private drawFrame(frame: number): void {
    this.blendContext.drawImage(this.canvas, frame % COLUMNS * WIDTH, Math.floor(frame / COLUMNS) * HEIGHT,
      WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT);
  }

  dispose(): void { this.canvas.width = this.canvas.height = this.blend.width = this.blend.height = 0; }
}
