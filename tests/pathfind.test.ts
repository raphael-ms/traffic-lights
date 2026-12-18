import { describe, expect, it } from 'vitest';
import { Grid, Tile } from '../src/sim/grid';
import { findPath, roadComponents } from '../src/sim/pathfind';

function roads(g: Grid, cells: [number, number][]) {
  for (const [x, z] of cells) g.set(x, z, Tile.Road);
}

describe('findPath', () => {
  it('finds a path along roads', () => {
    const g = new Grid(6, 6);
    roads(g, [[0, 0], [1, 0], [2, 0], [2, 1], [2, 2]]);
    const p = findPath(g, g.idx(0, 0), g.idx(2, 2));
    expect(p).toEqual([g.idx(0, 0), g.idx(1, 0), g.idx(2, 0), g.idx(2, 1), g.idx(2, 2)]);
  });

  it('returns null when disconnected', () => {
    const g = new Grid(6, 6);
    roads(g, [[0, 0], [2, 0]]);
    expect(findPath(g, g.idx(0, 0), g.idx(2, 0))).toBeNull();
  });

  it('avoids costly tiles when a detour exists', () => {
    const g = new Grid(5, 5);
    // Ring around (1..3, 1..3)
    for (let i = 1; i <= 3; i++) roads(g, [[i, 1], [i, 3], [1, i], [3, i]]);
    const cost = new Float32Array(25);
    cost[g.idx(2, 1)] = 50;
    const p = findPath(g, g.idx(1, 1), g.idx(3, 1), cost)!;
    expect(p).not.toContain(g.idx(2, 1));
  });

  it('labels components', () => {
    const g = new Grid(6, 6);
    roads(g, [[0, 0], [1, 0], [4, 4]]);
    const c = roadComponents(g);
    expect(c[g.idx(0, 0)]).toBe(c[g.idx(1, 0)]);
    expect(c[g.idx(0, 0)]).not.toBe(c[g.idx(4, 4)]);
    expect(c[g.idx(3, 3)]).toBe(-1);
  });
});
