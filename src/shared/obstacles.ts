import type { Size } from './stage.ts';
export interface ObstacleRect { readonly id: string; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
export interface ViewObstacles { readonly view: 'host' | 'audience'; readonly mirrored: boolean; readonly space: 'view'; readonly rects: readonly ObstacleRect[] }
/** Clip DOM rectangles to a view, then convert to its stage-sized CSS pixel space.
 * Rectangles stay in DOM/view space. No camera or landmark X coordinates are flipped.
 */
export function readObstacleRects(container: Element, elements: Iterable<Element>, stage: Size): readonly ObstacleRect[] {
  const bounds = container.getBoundingClientRect();
  if (bounds.width <= 0 || bounds.height <= 0) return [];
  const result: ObstacleRect[] = [];
  for (const element of elements) {
    if (!element.getClientRects().length || getComputedStyle(element).visibility === 'hidden') continue;
    const box = element.getBoundingClientRect();
    const left = Math.max(bounds.left, box.left), top = Math.max(bounds.top, box.top);
    const right = Math.min(bounds.right, box.right), bottom = Math.min(bounds.bottom, box.bottom);
    if (right <= left || bottom <= top) continue;
    result.push({ id: element.getAttribute('data-gift-obstacle') || element.id || 'overlay',
      x: (left - bounds.left) * stage.width / bounds.width, y: (top - bounds.top) * stage.height / bounds.height,
      width: (right - left) * stage.width / bounds.width, height: (bottom - top) * stage.height / bounds.height });
  }
  return result;
}
