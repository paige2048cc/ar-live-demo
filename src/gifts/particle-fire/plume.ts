import type { FireGlyphs } from './glyphs.ts';
import type { PlumeMotion } from './motion.ts';

const WIDTH = 192;
const HEIGHT = 224;
const FRAMES = 24;
const GRAIN_WRAP = 53;
const COLUMNS = 6;
const TAU = Math.PI * 2;

function smoothstep(low: number, high: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
}

const COBALT = [40, 91, 205] as const;
const CYAN = [62, 209, 251] as const;
const COPPER = [244, 119, 87] as const;
const PEARL = [225, 248, 216] as const;

function bell(x: number, y: number, width: number, height: number): number {
  return Math.exp(-((x / width) ** 2 + (y / height) ** 2));
}

function fieldAt(u: number, v: number, x: number, y: number, phase: number): number {
  const roll = 1 + 0.18 * Math.sin(v * 10 + u * 3 + phase)
    + 0.10 * Math.cos(v * 17 - u * 7 + phase * 2);
  const base = bell(u - 0.07, v - 0.37, 0.49, 0.31);
  const bridge = bell(u + 0.08, v + 0.03, 0.39, 0.49);
  const wake = bell(u + 0.16, v + 0.56, 0.36, 0.30);
  const boundary = (1 - smoothstep(0.72, 0.99, Math.abs(x)))
    * (1 - smoothstep(0.72, 0.99, Math.abs(y)));
  return (base * 0.83 + bridge * 0.62 + wake * 0.24) * roll * boundary;
}

function plumeLean(y: number, phase: number): number {
  return (1 - y) * 0.5 * (0.20 * Math.sin(phase + y * 4.3) + 0.08 * Math.sin(phase * 2 + y * 6));
}

function plumePulse(y: number, phase: number): number {
  return 1 + 0.09 * Math.sin(phase + y * 4);
}

function plumeV(x: number, y: number, phase: number): number {
  return y + 0.065 * Math.cos(phase + x * 5 + y * 3);
}

interface PlumePoint {
  x: number;
  y: number;
}

function projectParticle(x: number, y: number, width: number, bands: readonly PlumePoint[], point: PlumePoint): void {
  const row = (y + 1) * 0.5 * (bands.length - 1);
  const band = Math.min(bands.length - 2, Math.floor(row));
  const top = bands[band]!, bottom = bands[band + 1]!;
  const offset = row - band;
  point.x = x * width * 0.5 + top.x + (bottom.x - top.x) * offset;
  point.y = top.y + (bottom.y - top.y) * offset;
}

const GRAINS = Array.from({ length: 720 }, (_, i) => {
  const phase = i * 0.61803398875 % 1;
  const x = (i * 0.754877666 % 1) * 1.78 - 0.89;
  return { phase, x, speed: 0.19 + (i * 0.56984029 % 1) * 0.22, seed: i };
});

const CHARACTER_LANES = 13;
const CHARACTER_ROWS = 11;
const HIGHLIGHT_RADIUS = { u: 0.49, v: 0.45 };
const CHARACTER_TRAVEL = 0.56;
const CHARACTER_PATH_CENTER = { u: 0.045, v: 0.25 };
const CHARACTERS = Array.from({ length: CHARACTER_LANES * CHARACTER_ROWS }, (_, index) => {
  const lane = index % CHARACTER_LANES;
  const row = Math.floor(index / CHARACTER_LANES);
  const phase = (row + 0.18 + (lane * 0.61803398875 % 1) * 0.64) / CHARACTER_ROWS;
  const lateral = (lane - (CHARACTER_LANES - 1) / 2) * 0.075 + (index * 0.754877666 % 1 - 0.5) * 0.027;
  return { phase, lateral, speed: 0.44 + (lane * 0.56984029 % 1) * 0.052 };
});

/** A single connected density field with a broad root and a thinner rising wake.
 * Every part shares the same low-frequency deformation and upward-moving heat.
 */
export class PlumeAtlas {
  private readonly highlightCenters: { u: number; v: number }[] = [];
  private readonly canvas = document.createElement('canvas');
  private readonly blend = document.createElement('canvas');
  private readonly blendContext: CanvasRenderingContext2D;
  private readonly warped = document.createElement('canvas');
  private readonly warpContext: CanvasRenderingContext2D;

  constructor() {
    this.canvas.width = COLUMNS * WIDTH;
    this.canvas.height = Math.ceil(FRAMES / COLUMNS) * HEIGHT;
    this.blend.width = WIDTH;
    this.blend.height = HEIGHT;
    this.warped.width = WIDTH * 2;
    this.warped.height = HEIGHT * 2;
    const context = this.canvas.getContext('2d');
    const blendContext = this.blend.getContext('2d');
    const warpContext = this.warped.getContext('2d');
    if (!context || !blendContext || !warpContext) throw new Error('Particle Fire could not create its plume texture.');
    this.blendContext = blendContext;
    this.warpContext = warpContext;
    blendContext.globalCompositeOperation = 'lighter';
    const image = context.createImageData(WIDTH, HEIGHT);
    const pixels = image.data;
    const noise = new Float32Array(WIDTH * GRAIN_WRAP);
    let seed = 0x6d2b79f5;
    for (let i = 0; i < noise.length; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      noise[i] = (seed >>> 0) / 0x100000000;
    }
    for (let frame = 0; frame < FRAMES; frame++) {
      const phase = frame / FRAMES * TAU;
      let hotWeight = 0, hotU = 0, hotV = 0;
      for (let row = 0; row < HEIGHT; row++) {
        const scroll = row + frame * GRAIN_WRAP / FRAMES;
        const noiseRow = Math.floor(scroll);
        const noiseMix = scroll - noiseRow;
        const y = row / (HEIGHT - 1) * 2 - 1;
        // A bend travels up the whole plume, with the base staying comparatively anchored.
        const lean = plumeLean(y, phase);
        const pulse = plumePulse(y, phase);
        for (let column = 0; column < WIDTH; column++) {
          const x = column / (WIDTH - 1) * 2 - 1;
          const u = (x - lean + 0.12 * y) / pulse;
          const v = plumeV(x, y, phase);
          const field = fieldAt(u, v, x, y, phase);
          const core = smoothstep(0.30, 1.09, field);
          // Weight the hottest pixels heavily so the center follows the bright core
          // without jumping between neighboring texels.
          if (field > 0.7) {
            const heat = field ** 16;
            hotWeight += heat;
            hotU += u * heat;
            hotV += v * heat;
          }
          // Color comes from position in the flow. The hot channels do not all
          // turn yellow as density rises.
          const warmSide = smoothstep(-0.38, 0.18, -u + 0.24 * Math.sin(phase + v * 7) + v * 0.19);
          const brightBlue = smoothstep(0.17, 0.86, field);
          const whiteCore = core * 0.46;
          const density = smoothstep(0.09, 0.54, field);
          const edge = smoothstep(0.075, 0.5, field);
          const a = noise[noiseRow % GRAIN_WRAP * WIDTH + column]!;
          const b = noise[(noiseRow + 1) % GRAIN_WRAP * WIDTH + column]!;
          const grain = a + (b - a) * noiseMix;
          const glint = smoothstep(0.69, 1, grain) * smoothstep(0.052, 0.46, field);
          const i = (row * WIDTH + column) * 4;
          for (let channel = 0; channel < 3; channel++) {
            const blue = COBALT[channel]! + (CYAN[channel]! - COBALT[channel]!) * brightBlue;
            const color = blue + (COPPER[channel]! - blue) * warmSide;
            const hot = color + (PEARL[channel]! - color) * whiteCore;
            pixels[i + channel] = hot + (255 - hot) * glint * 0.44;
          }
          pixels[i + 3] = 255 * Math.min(0.92, density * (0.51 + core * 0.35) * (0.25 + edge * 0.75) * (0.84 + grain * 0.16) + glint * 0.24);

        }
      }
      this.highlightCenters.push({ u: hotU / hotWeight, v: hotV / hotWeight });
      context.putImageData(image, frame % COLUMNS * WIDTH, Math.floor(frame / COLUMNS) * HEIGHT);
    }
  }

  draw(ctx: CanvasRenderingContext2D, time: number, x: number, y: number,
    width: number, height: number, angle: number, opacity: number, motion: PlumeMotion, density: number,
    glyphs?: FireGlyphs): void {
    if (opacity <= 0.01) return;
    const frame = time * 12 % FRAMES;
    const first = Math.floor(frame);
    const fraction = frame - first;
    this.sampleFrame(first, fraction);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha = opacity;
    const strips = 24;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    // Warp horizontal strips of the same connected animated field. Offsets are
    // sampled at shared row edges so the flame keeps a continuous silhouette.
    const at = (row: number) => {
      const { x: dx, y: dy } = motion.offset(1 - row / strips);
      return { x: dx * cos + dy * sin, y: height * (row / strips - 0.5) - dx * sin + dy * cos };
    };
    const bands = Array.from({ length: strips + 1 }, (_, row) => at(row));
    const warp = this.warpContext;
    warp.clearRect(0, 0, this.warped.width, this.warped.height);
    const sx = WIDTH / width, sy = HEIGHT / height;
    for (let row = 0; row < strips; row++) {
      const top = bands[row]!, bottom = bands[row + 1]!;
      const sourceTop = Math.round(HEIGHT * row / strips);
      const sourceBottom = Math.round(HEIGHT * (row + 1) / strips);
      const targetTop = Math.round(top.y * sy);
      const targetBottom = Math.round(bottom.y * sy);
      if (targetBottom <= targetTop) continue;
      const stripHeight = targetBottom - targetTop;
      warp.save();
      warp.transform(1, 0, (bottom.x - top.x) * sx / stripHeight, 1,
        top.x * sx + WIDTH, targetTop + HEIGHT);
      warp.drawImage(this.blend, 0, sourceTop, WIDTH, sourceBottom - sourceTop,
        -WIDTH / 2, 0, WIDTH, stripHeight);
      warp.restore();
    }
    ctx.drawImage(this.warped, -width, -height, width * 2, height * 2);
    this.drawGrains(ctx, time, width, opacity, density, bands);
    if (glyphs) {
      // Match the highlight center to the same two atlas frames as the fire.
      const current = this.highlightCenters[first]!;
      const next = this.highlightCenters[(first + 1) % FRAMES]!;
      const centerU = current.u + (next.u - current.u) * fraction;
      const centerV = current.v + (next.v - current.v) * fraction;
      this.drawCharacters(ctx, glyphs, time, width, opacity, bands, centerU, centerV);
    }
    ctx.restore();
  }

  private drawGrains(ctx: CanvasRenderingContext2D, time: number, width: number,
    opacity: number, density: number, bands: readonly PlumePoint[]): void {
    const fieldPhase = time * TAU / 2;
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = '#e5f1ff';
    const amount = Math.round(GRAINS.length * density);
    const point = { x: 0, y: 0 };
    for (let i = 0; i < amount; i++) {
      const grain = GRAINS[i]!;
      const rise = (grain.phase + time * grain.speed) % 1;
      const y = 1 - rise * 2;
      const x = grain.x + Math.sin(time * 2.2 + grain.seed) * 0.062;
      const u = (x - plumeLean(y, fieldPhase) + 0.12 * y) / plumePulse(y, fieldPhase);
      const v = plumeV(x, y, fieldPhase);
      const field = fieldAt(u, v, x, y, fieldPhase);
      // Independent grains rise through the animated core and disappear as they leave it.
      const glow = smoothstep(0.048, 0.49, field) * (0.43 + (i * 0.373 % 1) * 0.48);
      if (glow < 0.025) continue;
      projectParticle(x, y, width, bands, point);
      const size = Math.max(0.46, Math.min(1.36, width * (0.0017 + (i * 0.455 % 1) * 0.0026)));
      ctx.globalAlpha = opacity * glow;
      ctx.fillRect(point.x, point.y, size, size);
    }
  }

  private drawCharacters(ctx: CanvasRenderingContext2D, glyphs: FireGlyphs, time: number,
    width: number, opacity: number, bands: readonly PlumePoint[], centerU: number, centerV: number): void {
    const phase = time * TAU / 2;
    const size = Math.max(5, Math.min(18, width * 0.044));
    const point = { x: 0, y: 0 };
    ctx.globalCompositeOperation = 'source-over';
    for (const [index, character] of CHARACTERS.entries()) {
      const rise = (character.phase + time * character.speed) % 1;
      // The hot core lights the stream as it passes through. It cannot move
      // existing characters against the plume's upward flow.
      const y = CHARACTER_PATH_CENTER.v + CHARACTER_TRAVEL * (1 - rise * 2);
      const u = CHARACTER_PATH_CENTER.u + character.lateral + Math.sin(rise * 5 + index) * 0.015;
      const x = u * plumePulse(y, phase) + plumeLean(y, phase) - 0.12 * y;
      const v = plumeV(x, y, phase);
      const field = fieldAt(u, v, x, y, phase);
      const distance = ((u - centerU) / HIGHLIGHT_RADIUS.u) ** 2
        + ((v - centerV) / HIGHLIGHT_RADIUS.v) ** 2;
      const falloff = 1 - smoothstep(0, 1.15, distance);
      const life = smoothstep(0, 0.13, rise) * (1 - smoothstep(0.87, 1, rise));
      const glow = smoothstep(0.42, 1.01, field) * falloff * life;
      if (glow < 0.025) continue;
      projectParticle(x, y, width, bands, point);
      ctx.globalAlpha = opacity * glow;
      glyphs.draw(ctx, index, point.x, point.y, size);
    }
  }

  drawMiniature(ctx: CanvasRenderingContext2D, time: number, anchor: PlumePoint,
    width: number, height: number, angle: number, opacity: number): void {
    const frame = time * 12 % FRAMES;
    const first = Math.floor(frame);
    this.sampleFrame(first, frame - first);
    ctx.save();
    ctx.translate(anchor.x, anchor.y);
    ctx.rotate(angle);
    ctx.globalAlpha = opacity;
    ctx.drawImage(this.blend, -width / 2, -height * 0.82, width, height);
    ctx.restore();
  }

  private sampleFrame(first: number, fraction: number): void {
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
  }

  private drawFrame(frame: number): void {
    this.blendContext.drawImage(this.canvas, frame % COLUMNS * WIDTH, Math.floor(frame / COLUMNS) * HEIGHT,
      WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT);
  }

  dispose(): void {
    for (const canvas of [this.canvas, this.blend, this.warped]) canvas.width = canvas.height = 0;
  }
}
