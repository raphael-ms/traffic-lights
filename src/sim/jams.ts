import { Vehicle } from './vehicle';

/** Seconds stopped before a vehicle counts as jammed. */
export const JAM_STUCK = 6;
/** Jammed vehicles queued toward a tile needed to flag it. */
export const JAM_MIN = 3;

export interface Jam {
  tile: number;
  vehicles: number;
}

function isStuck(v: Vehicle): boolean {
  return v.stuckTime >= JAM_STUCK && v.dwell <= 0;
}

/**
 * Find jam hotspots. Each stuck vehicle's queue is followed forward along its
 * path through tiles that are themselves full of stuck vehicles, so the blame
 * lands on the bottleneck at the head of the queue, not on every queued tile.
 */
export function detectJams(vehicles: readonly Vehicle[]): Jam[] {
  const queued = new Set<number>();
  for (const v of vehicles) if (isStuck(v)) queued.add(v.path[v.k]);
  const counts = new Map<number, number>();
  for (const v of vehicles) {
    if (!isStuck(v)) continue;
    let k = Math.min(v.k + 1, v.path.length - 1);
    for (let steps = 0; steps < 40 && k < v.path.length - 1 && queued.has(v.path[k]); steps++) k++;
    const head = v.path[k];
    counts.set(head, (counts.get(head) ?? 0) + 1);
  }
  const jams: Jam[] = [];
  for (const [tile, n] of counts) if (n >= JAM_MIN) jams.push({ tile, vehicles: n });
  jams.sort((a, b) => b.vehicles - a.vehicles);
  return jams;
}
