export type Los = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';

/**
 * Upper delay bound (seconds) for grades A–E. The Highway Capacity Manual uses
 * 10/20/35/55/80 s at signalized intersections; game signal cycles are about a
 * quarter of real ones, so the bounds are scaled to match.
 */
export const LOS_BOUNDS: [Los, number][] = [
  ['A', 2.5],
  ['B', 5],
  ['C', 9],
  ['D', 14],
  ['E', 20],
];

export const LOS_LABEL: Record<Los, string> = {
  A: 'free flow',
  B: 'smooth',
  C: 'stable',
  D: 'busy',
  E: 'at capacity',
  F: 'failing',
};

/** Grade a junction by its average control delay per vehicle. */
export function levelOfService(delay: number): Los {
  for (const [g, max] of LOS_BOUNDS) if (delay <= max) return g;
  return 'F';
}
