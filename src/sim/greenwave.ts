import { DX, DZ, Dir } from './grid';
import { Axis } from './signal';
import { World } from './world';

/** Speed the wave assumes, in tiles per second (a little under car top speed). */
export const WAVE_SPEED = 1.5;
/** Farthest a wave reaches from the signal it starts at, in tiles. */
export const WAVE_REACH = 40;

export interface WaveResult {
  /** Signals retimed, not counting the one the wave starts at. */
  coordinated: number;
  /** Adaptive signals left alone along the corridor. */
  skippedAdaptive: number;
}

/**
 * Time the fixed signals along a straight corridor so that a car leaving the
 * starting signal on green, heading in `dir`, meets green at each light after it.
 * The corridor follows road tiles in a straight line and ends at a roundabout or
 * where the road ends. Every signal on it gets the starting signal's green times,
 * so all of them share one cycle length.
 */
export function greenWave(world: World, x: number, z: number, dir: Dir, speed = WAVE_SPEED): WaveResult {
  const grid = world.grid;
  const origin = world.signals.get(grid.idx(x, z));
  const result: WaveResult = { coordinated: 0, skippedAdaptive: 0 };
  if (!origin) return result;
  const axis = (dir % 2) as Axis;
  const base = origin.position - origin.greenStart(axis);
  for (let d = 1; d <= WAVE_REACH; d++) {
    const tx = x + DX[dir] * d;
    const tz = z + DZ[dir] * d;
    if (!grid.inBounds(tx, tz) || !grid.isRoad(tx, tz)) break;
    const idx = grid.idx(tx, tz);
    if (world.roundabouts.has(idx)) break;
    const sig = world.signals.get(idx);
    if (!sig) continue;
    if (sig.mode === 'adaptive') {
      result.skippedAdaptive++;
      continue;
    }
    sig.green = [...origin.green];
    const travel = d / speed;
    sig.setPosition(base - travel + sig.greenStart(axis));
    result.coordinated++;
  }
  return result;
}
