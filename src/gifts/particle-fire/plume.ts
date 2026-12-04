const WIDTH = 156;
const HEIGHT = 188;
const FRAMES = 24;
const COLUMNS = 6;
const TAU = Math.PI * 2;

function smoothstep(low: number, high: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

const BLUE_EDGE = [43, 108, 235] as const;
const BLUE_SURFACE = [88, 171, 253] as const;
const RED_BODY = [238, 63, 61] as const;
const YELLOW_HIGHLIGHT = [255, 214, 83] as const;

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
    const grains = new Float32Array(WIDTH * HEIGHT);
    let seed = 0x6d2b79f5;
    for (let i = 0; i < grains.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      grains[i] = (seed >>> 0) / 0x100000000;
    }

    for (let frame = 0; frame < FRAMES; frame++) {
      const phase = frame / FRAMES * TAU;
      for (let row = 0; row < HEIGHT; row++) {
        const y = row / (HEIGHT - 1) * 2 - 1;
        const lift = (1 - y) / 2;
        // Keep the broad base anchored. The crown leans and curls as a single
        // contour, with the same rolling disturbance moving up its interior.
        const lean = lift * (0.26 * Math.sin(phase + y * 2.65) + 0.08 * Math.sin(phase * 2 + y * 3.6))
          + lift ** 2 * 0.25;
        const swell = 1 + 0.10 * Math.sin(phase + y * 4.4);
        for (let column = 0; column < WIDTH; column++) {
          const x = column / (WIDTH - 1) * 2 - 1;
          const v = y + 0.052 * Math.cos(phase + x * 4 + y * 3);
          const rise = smoothstep(-0.95, -0.61, v);
          const base = smoothstep(-0.59, 0.53, v);
          const spread = (0.16 + 0.37 * base + 0.07 * rise) * swell;
          const side = (x - lean) / spread;
          const contour = Math.exp(-1.35 * side * side);
          const root = 1 - smoothstep(0.48, 0.94, v);
          const roll = 1 + 0.13 * Math.sin(v * 10 + side * 1.7 + phase)
            + 0.065 * Math.cos(v * 16 - side * 2.8 + phase * 2);
          const boundary = 1 - smoothstep(0.75, 0.99, Math.abs(x));
          const field = contour * rise * root * (0.72 + 0.53 * base) * roll * boundary;
          // Nested bands share the same field and move together as the fire rolls.
          const blueBand = smoothstep(0.12, 0.40, field);
          const redBand = smoothstep(0.35, 0.63, field);
          const yellowBand = smoothstep(0.86, 1.17, field) * 0.96;
          const grain = grains[row * WIDTH + column]!;
          const density = smoothstep(0.055, 0.48, field);
          const edgeBreakup = smoothstep(0.07, 0.42, field + (grain - 0.5) * 0.33);
          const fleck = smoothstep(0.82, 1, grain) * smoothstep(0.045, 0.37, field);
          const glint = fleck * 0.34;
          const i = (row * WIDTH + column) * 4;
          for (let channel = 0; channel < 3; channel++) {
            const blue = BLUE_EDGE[channel]! + (BLUE_SURFACE[channel]! - BLUE_EDGE[channel]!) * blueBand;
            const red = blue + (RED_BODY[channel]! - blue) * redBand;
            const heat = red + (YELLOW_HIGHLIGHT[channel]! - red) * yellowBand;
            pixels[i + channel] = heat + (255 - heat) * glint;
          }
          pixels[i + 3] = 255 * Math.min(0.83, density * (0.53 + redBand * 0.32) * (0.32 + edgeBreakup * 0.68)
            * (0.79 + grain * 0.21) + fleck * 0.26);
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
