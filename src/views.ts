export interface CanvasView {
  readonly canvas: HTMLCanvasElement;
  readonly mirrored: boolean;
  readonly enabled?: () => boolean;
}

/** Copies only: adding a view never invokes perception or scene rendering. */
export class ViewPresenter {
  private readonly targets: { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D; enabled: () => boolean }[];

  constructor(views: readonly CanvasView[]) {
    this.targets = views.map(({ canvas, mirrored, enabled = () => true }) => {
      canvas.classList.toggle('is-mirrored', mirrored);
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Canvas rendering is unavailable. Try another browser.');
      return { canvas, context, enabled };
    });
  }

  present(source: HTMLCanvasElement): void {
    for (const { canvas, context, enabled } of this.targets) {
      if (!enabled()) continue;
      if (canvas.width !== source.width) canvas.width = source.width;
      if (canvas.height !== source.height) canvas.height = source.height;
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
    }
  }

  clear(): void {
    for (const { canvas, context } of this.targets) context.clearRect(0, 0, canvas.width, canvas.height);
  }
}
