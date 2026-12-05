import { normalizedToStagePixel, type Point } from '../../shared/stage.ts';
import type { PerceptionResult } from '../../vision.ts';

export function mouthFeatures(perception: PerceptionResult) {
  const landmarks = perception.faceLandmarks[0];
  const upper = landmarks?.[13], lower = landmarks?.[14];
  const left = landmarks?.[78], right = landmarks?.[308];
  const faceLeft = landmarks?.[234], faceRight = landmarks?.[454];
  const blend = perception.faceBlendshapes[0];
  if (!upper || !lower || !left || !right || !faceLeft || !faceRight || !blend) return null;
  const distance = (a: Point, b: Point): number => Math.hypot(
    (a.x - b.x) * perception.sourceSize.width, (a.y - b.y) * perception.sourceSize.height,
  );
  const faceWidth = distance(faceLeft, faceRight);
  if (faceWidth < 1) return null;
  const aperture = distance(upper, lower) / faceWidth;
  const width = distance(left, right) / faceWidth;
  const funnel = blend.mouthFunnel ?? 0;
  const pucker = blend.mouthPucker ?? 0;
  const round = Math.max(funnel, pucker * 0.85);
  const compact = width < 0.34 && aperture < 0.16 && (blend.jawOpen ?? 0) < 0.52;
  const position = normalizedToStagePixel({ x: (upper.x + lower.x) / 2, y: (upper.y + lower.y) / 2 }, perception.stage);
  return { position, score: compact ? round : 0, funnel, pucker };
}
