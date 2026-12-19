/**
 * Winter follows the real calendar (December to February, northern
 * hemisphere): showers fall as snow and settle on the ground. A
 * `?season=winter` or `?season=summer` query parameter overrides it.
 */
export function isWinter(now = new Date(), search = typeof location !== 'undefined' ? location.search : ''): boolean {
  const forced = new URLSearchParams(search).get('season');
  if (forced === 'winter') return true;
  if (forced === 'summer') return false;
  const m = now.getMonth();
  return m === 11 || m === 0 || m === 1;
}

/** Snow cover 0..1 after `dt` seconds: it builds while snowing and melts slowly after. */
export function nextSnowCover(cover: number, snowing: number, dt: number): number {
  const next = snowing > 0.05 ? cover + dt * 0.035 * snowing : cover - dt * 0.006;
  return Math.max(0, Math.min(1, next));
}
