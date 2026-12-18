import { describe, expect, it } from 'vitest';
import { E, Grid, N, S, Tile, W, opposite, tileCenter, turnLeft, turnRight, worldToTile } from '../src/sim/grid';

describe('Grid', () => {
  it('stores and reads tiles', () => {
    const g = new Grid(8, 8);
    g.set(2, 3, Tile.Road);
    expect(g.get(2, 3)).toBe(Tile.Road);
    expect(g.isRoad(2, 3)).toBe(true);
    expect(g.get(-1, 0)).toBe(Tile.Empty);
  });

  it('computes road neighbor masks', () => {
    const g = new Grid(5, 5);
    g.set(2, 2, Tile.Road);
    g.set(2, 1, Tile.Road); // north
    g.set(3, 2, Tile.Road); // east
    expect(g.roadMask(2, 2)).toBe((1 << N) | (1 << E));
    expect(g.roadNeighborCount(2, 2)).toBe(2);
  });

  it('rotates directions', () => {
    expect(opposite(N)).toBe(S);
    expect(turnRight(N)).toBe(E);
    expect(turnLeft(N)).toBe(W);
    expect(turnRight(W)).toBe(N);
  });

  it('round-trips world and tile coords', () => {
    const g = new Grid(10, 6);
    const c = tileCenter(g, 7, 2);
    expect(worldToTile(g, c.x, c.z)).toEqual({ x: 7, z: 2 });
  });

  it('unlocks a centered square', () => {
    const g = new Grid(20, 20);
    g.unlockCentered(10);
    expect(g.isUnlocked(5, 5)).toBe(true);
    expect(g.isUnlocked(4, 5)).toBe(false);
    expect(g.isUnlocked(14, 14)).toBe(true);
    expect(g.isUnlocked(15, 14)).toBe(false);
  });
});
