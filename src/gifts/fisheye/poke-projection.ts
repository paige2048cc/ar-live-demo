import { normalizedToStagePixel, type Point, type Stage } from '../../shared/stage.ts';
import { glassSample, locateSample, type SurfaceMap } from './surface.ts';

/** Map a camera landmark to the unwarped texture sample space. */
export function cameraPointInGlass(point: Point, stage: Stage, fit: number, inner: number): Point | null {
  const pixel = normalizedToStagePixel(point, stage, { clip: false });
  if (!pixel) return null;
  const unit = fit / (inner * Math.min(stage.width, stage.height));
  return { x: (pixel.x - stage.width * 0.5) * unit, y: (pixel.y - stage.height * 0.5) * unit };
}

export function baseSampleMap(focus: Point, strength: number): SurfaceMap {
  return (point) => glassSample(point, focus, strength, [], [], 1, 1);
}

export function projectOnBase(point: Point, map: SurfaceMap): Point | null {
  return locateSample(map, point, point);
}
