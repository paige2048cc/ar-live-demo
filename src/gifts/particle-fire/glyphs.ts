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

  draw(ctx: CanvasRenderingContext2D, index: number, x: number, y: number, size: number): void {
    ctx.drawImage(this.atlas, index % SYMBOLS.length * CELL, 0, CELL, CELL,
      x - size * 0.5, y - size * 0.5, size, size);
  }

  dispose(): void { this.atlas.width = this.atlas.height = 0; }
}
