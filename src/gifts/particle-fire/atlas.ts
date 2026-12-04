const GLYPHS = ['*', '+', '=', '2', ':', '/', '·', 't'] as const;
// Same blue, cyan, copper and pale accents as d303218.
export const COLORS = ['#285bcd', '#3ed1fb', '#f47757', '#e1f8d8', '#9ccdea'] as const;
const CELL = 32;
const GLOW = 48;

export class FireAtlas {
  private readonly glyphs = document.createElement('canvas');
  private readonly glows = document.createElement('canvas');

  constructor() {
    this.glyphs.width = CELL * GLYPHS.length;
    this.glyphs.height = CELL;
    this.glows.width = GLOW * COLORS.length;
    this.glows.height = GLOW;
    const glyphs = this.glyphs.getContext('2d');
    const glows = this.glows.getContext('2d');
    if (!glyphs || !glows) throw new Error('Particle Fire could not create its textures.');
    glyphs.font = '24px monospace';
    glyphs.textAlign = 'center';
    glyphs.textBaseline = 'middle';
    glyphs.shadowColor = '#071732bb';
    glyphs.shadowBlur = 3;
    glyphs.fillStyle = '#fff';
    GLYPHS.forEach((symbol, column) => glyphs.fillText(symbol, (column + 0.5) * CELL, 0.54 * CELL));
    COLORS.forEach((color, column) => {
      const x = (column + 0.5) * GLOW, y = GLOW / 2;
      const glow = glows.createRadialGradient(x, y, 0, x, y, GLOW / 2);
      glow.addColorStop(0, color + 'a8');
      glow.addColorStop(0.46, color + '47');
      glow.addColorStop(1, color + '00');
      glows.fillStyle = glow;
      glows.fillRect(column * GLOW, 0, GLOW, GLOW);
    });
  }

  drawGlyph(ctx: CanvasRenderingContext2D, glyph: number, x: number, y: number, size: number): void {
    ctx.drawImage(this.glyphs, glyph % GLYPHS.length * CELL, 0,
      CELL, CELL, x - size / 2, y - size / 2, size, size);
  }

  drawGlow(ctx: CanvasRenderingContext2D, color: number, x: number, y: number, size: number): void {
    ctx.drawImage(this.glows, color * GLOW, 0, GLOW, GLOW, x - size / 2, y - size / 2, size, size);
  }

  dispose(): void {
    this.glyphs.width = this.glyphs.height = this.glows.width = this.glows.height = 0;
  }
}
