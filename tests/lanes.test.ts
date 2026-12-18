import { describe, expect, it } from 'vitest';
import { E, N, S, W } from '../src/sim/grid';
import { LANE_OFFSET, dirBetween, laneCurve, sampleCurve } from '../src/sim/lanes';

describe('lane curves', () => {
  it('straight lanes are one tile long and offset to the right', () => {
    const c = laneCurve(N, N);
    expect(c.length).toBeCloseTo(1, 3);
    const p = { x: 0, z: 0 };
    sampleCurve(c, 0, p);
    // Heading north (-z), right is east (+x).
    expect(p.x).toBeCloseTo(LANE_OFFSET);
    expect(p.z).toBeCloseTo(0.5);
  });

  it('right turns are shorter than left turns', () => {
    expect(laneCurve(N, E).length).toBeLessThan(laneCurve(N, W).length);
  });

  it('turn curves end on the exit edge in the exit lane', () => {
    const p = { x: 0, z: 0 };
    const c = laneCurve(N, E);
    sampleCurve(c, c.length, p);
    expect(p.x).toBeCloseTo(0.5);
    expect(p.z).toBeCloseTo(LANE_OFFSET); // heading east, right is south (+z)
  });

  it('reports heading along travel', () => {
    const p = { x: 0, z: 0 };
    const h = sampleCurve(laneCurve(S, S), 0.5, p);
    expect(h).toBeCloseTo(0); // +z
  });

  it('computes directions between tiles', () => {
    expect(dirBetween(1, 1, 1, 0)).toBe(N);
    expect(dirBetween(1, 1, 2, 1)).toBe(E);
    expect(dirBetween(1, 1, 1, 2)).toBe(S);
    expect(dirBetween(1, 1, 0, 1)).toBe(W);
  });
});
