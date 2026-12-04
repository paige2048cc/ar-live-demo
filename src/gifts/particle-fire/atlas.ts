const GLYPHS = ['*', '+', '=', '2', ':', '/', '·', 't'] as const;
export const COLORS = ['#aad9ff', '#758bff', '#ff9b93', '#ffd179', '#ff7774'] as const;
const CELL = 32;

export class FireAtlas {
  private readonly glyphs = document.createElement('canvas');

  constructor() {
    this.glyphs.width = CELL * GLYPHS.length;
    this.glyphs.height = CELL;
    const glyphs = this.glyphs.getContext('2d');
    if (!glyphs) throw new Error('Particle Fire could not create its textures.');
    glyphs.font = '24px monospace';
    glyphs.textAlign = 'center';
    glyphs.textBaseline = 'middle';
    glyphs.shadowColor = '#071732bb';
    glyphs.shadowBlur = 3;
    glyphs.fillStyle = '#fff';
    GLYPHS.forEach((symbol, column) => glyphs.fillText(symbol, (column + 0.5) * CELL, 0.54 * CELL));
  }

  drawGlyph(ctx: CanvasRenderingContext2D, glyph: number, x: number, y: number, size: number): void {
    ctx.drawImage(this.glyphs, glyph % GLYPHS.length * CELL, 0,
      CELL, CELL, x - size / 2, y - size / 2, size, size);
  }

  dispose(): void {
    this.glyphs.width = this.glyphs.height = 0;
  }
}
