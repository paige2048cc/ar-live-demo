import type { Point } from '../shared/stage.ts';

/** The opening pair sends one like. Each subsequent tap is independent. */
export class TapLikes {
  private previous: { point: Point; time: number } | null = null;
  private enabled = false;

  tap(point: Point, time: number): boolean {
    if (this.enabled) return true;
    const previous = this.previous;
    this.previous = { point, time };
    if (previous && time - previous.time <= 360 && Math.hypot(point.x - previous.point.x, point.y - previous.point.y) <= 48) {
      this.enabled = true;
      this.previous = null;
    }
    return this.enabled;
  }

  reset(): void {
    this.previous = null;
    this.enabled = false;
  }
}

const maxVisibleHearts = 24;
const sway = [-22, 19, -16, 24] as const;

export function floatLike(layer: HTMLElement, point: Point, count: number): void {
  if (layer.children.length >= maxVisibleHearts) layer.firstElementChild?.remove();
  const heart = document.createElement('span');
  heart.className = 'floating-like';
  heart.textContent = '♥';
  heart.style.left = `${Math.min(0.95, Math.max(0.05, point.x)) * 100}%`;
  heart.style.top = `${Math.min(0.93, Math.max(0.24, point.y)) * 100}%`;
  heart.style.setProperty('--like-sway', `${sway[count % sway.length]}px`);
  heart.addEventListener('animationend', () => heart.remove(), { once: true });
  layer.append(heart);
}
