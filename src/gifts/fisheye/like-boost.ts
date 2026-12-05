/** Respond early and flatten at the ceiling, without a threshold event. */
export function likeBoostTarget(likes: number, likesForMax: number): number {
  const progress = Math.min(1, Math.max(0, likes / likesForMax));
  return 1 - (1 - progress) ** 3;
}
