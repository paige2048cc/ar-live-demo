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
          const bridge = bell(u + 0.08, v + 0.11, 0.49, 0.54);
          const wake = bell(u + 0.16, v + 0.55, 0.43, 0.34);
          const boundary = (1 - smoothstep(0.72, 0.99, Math.abs(x)))
            * (1 - smoothstep(0.72, 0.99, Math.abs(y)));
          const field = (base * 0.83 + bridge * 0.62 + wake * 0.30) * roll * boundary;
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
          pixels[i + 3] = 255 * Math.min(0.98, density * (0.65 + redBand * 0.36) * (0.38 + edgeBreakup * 0.62)
            * (0.79 + grain * 0.21) + fleck * 0.28);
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
