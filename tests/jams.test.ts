import { describe, expect, it } from 'vitest';
import { detectJams, JAM_STUCK } from '../src/sim/jams';
import { Vehicle } from '../src/sim/vehicle';

function stuck(path: number[], k: number, t = JAM_STUCK + 1, dwell = 0): Vehicle {
  return { path, k, stuckTime: t, dwell } as unknown as Vehicle;
}

describe('detectJams', () => {
  it('flags tiles with several stuck vehicles waiting to enter', () => {
    const vs = [stuck([1, 2, 3], 1), stuck([4, 5, 3], 1), stuck([6, 7, 3], 1), stuck([8, 9], 0)];
    expect(detectJams(vs)).toEqual([{ tile: 3, vehicles: 3 }]);
  });

  it('ignores moving and dwelling vehicles', () => {
    const vs = [stuck([1, 3], 0, 1), stuck([2, 3], 0, 1), stuck([4, 3], 0, JAM_STUCK + 1, 2), stuck([5, 3], 0)];
    expect(detectJams(vs)).toEqual([]);
  });
});

describe('detectJams queue following', () => {
  it('blames the head of a queue, not every queued tile', () => {
    // A line of tiles 1..6 with 6 the junction; cars stuck on 2..5 all heading to 7.
    const path = [1, 2, 3, 4, 5, 6, 7];
    const vs = [stuck(path, 1), stuck(path, 2), stuck(path, 3), stuck(path, 4)];
    expect(detectJams(vs)).toEqual([{ tile: 6, vehicles: 4 }]);
  });
});
