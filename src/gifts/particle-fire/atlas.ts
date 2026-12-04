const GLYPHS = ['*', '+', '=', '2', ':', '/', '·', 'x'] as const;
export const COLORS = ['#c8fdff', '#a9dfed', '#ecffb7', '#fff5ae', '#ffbc91'] as const;
const CELL = 32;
const GLOW = 80;

export class FireAtlas {
  private readonly glyphs = document.createElement('canvas');
  private readonly glow = document.createElement('canvas');

  constructor() {
    this.glyphs.width = CELL * GLYPHS.length;
    this.glyphs.height = CELL * COLORS.length;
    this.glow.width = GLOW * COLORS.length;
    this.glow.height = GLOW;
    const glyphs = this.glyphs.getContext('2d');
    const glow = this.glow.getContext('2d');
    if (!glyphs || !glow) throw new Error('Particle Fire could not create its textures.');
    glyphs.font = '24px monospace';
    glyphs.textAlign = 'center';
    glyphs.textBaseline = 'middle';
    COLORS.forEach((color, row) => {
      glyphs.fillStyle = color;
      GLYPHS.forEach((symbol, column) => glyphs.fillText(symbol, (column + 0.5) * CELL, (row + 0.54) * CELL));
      const x = (row + 0.5) * GLOW, y = GLOW / 2;
      const gradient = glow.createRadialGradient(x, y, 0, x, y, GLOW / 2);
      gradient.addColorStop(0, color + 'cc');
      gradient.addColorStop(0.28, color + '66');
      gradient.addColorStop(0.66, color + '14');
      gradient.addColorStop(1, color + '00');
      glow.fillStyle = gradient;
      glow.fillRect(row * GLOW, 0, GLOW, GLOW);
    });
  }

  drawGlyph(ctx: CanvasRenderingContext2D, glyph: number, color: number, x: number, y: number, size: number): void {
    ctx.drawImage(this.glyphs, glyph % GLYPHS.length * CELL, color * CELL,
      CELL, CELL, x - size / 2, y - size / 2, size, size);
  }

  drawGlow(ctx: CanvasRenderingContext2D, color: number, x: number, y: number, width: number, height: number): void {
    ctx.drawImage(this.glow, color * GLOW, 0, GLOW, GLOW, x - width / 2, y - height / 2, width, height);
  }

  dispose(): void {
    this.glyphs.width = this.glyphs.height = this.glow.width = this.glow.height = 0;
  }
}
