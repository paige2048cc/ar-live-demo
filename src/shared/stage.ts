export interface Size {
  readonly width: number;
  readonly height: number;
}

export interface CropRegion extends Size {
  readonly x: number;
  readonly y: number;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

function requirePositive(...values: number[]): void {
  if (values.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new RangeError('Image dimensions and aspect ratio must be finite and positive.');
  }
}

/** Largest centered rectangle at the requested ratio, in original video pixels. */
export function calculateCrop(sourceWidth: number, sourceHeight: number,
  aspectRatio: number): CropRegion {
  requirePositive(sourceWidth, sourceHeight, aspectRatio);
  const width = Math.min(sourceWidth, sourceHeight * aspectRatio);
  const height = width / aspectRatio;
  return {
    x: (sourceWidth - width) / 2,
    y: (sourceHeight - height) / 2,
    width, height, sourceWidth, sourceHeight,
  };
}

/** Never mirrors or mutates landmarks. clip defaults to true for debug point drawing.
 * Connected geometry can retain off-stage anchors and let the render viewport clip it.
 */
export function normalizedToCropPixel(point: Point, crop: CropRegion, output: Size, options: {readonly clip?: boolean} = {}): Point | null {
  requirePositive(output.width, output.height);
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  const x = point.x * crop.sourceWidth - crop.x;
  const y = point.y * crop.sourceHeight - crop.y;
  if (options.clip !== false && (x < 0 || y < 0 || x > crop.width || y > crop.height)) return null;
  return { x: x / crop.width * output.width, y: y / crop.height * output.height };
}

/** Visible container, in CSS pixels. Future effects and physics use this space. */
export interface Stage extends Size {
  readonly crop: CropRegion;
}
export function calculateStage(source: Size, container: Size): Stage {
  requirePositive(container.width, container.height);
  return { width: container.width, height: container.height,
    crop: calculateCrop(source.width, source.height, container.width / container.height) };
}
export function normalizedToStagePixel(point: Point, stage: Stage, options: {readonly clip?: boolean} = {}): Point | null {
  return normalizedToCropPixel(point, stage.crop, stage, options);
}

export interface StageBounds { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }
/** Shared physical boundaries in unmirrored stage CSS pixels. */
export function stageBounds(stage: Size): StageBounds {
  requirePositive(stage.width, stage.height);
  return { left: 0, top: 0, right: stage.width, bottom: stage.height };
}
