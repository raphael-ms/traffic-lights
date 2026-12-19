import { describe, expect, it } from 'vitest';
import { Grid, Tile } from '../src/sim/grid';
import { lampSpots } from '../src/render/streetlights';

describe('lampSpots', () => {
  it('lights every other tile of a straight street, alternating sides', () => {
    const g = new Grid(12, 5);
    for (let x = 0; x < 12; x++) g.set(x, 2, Tile.Road);
    const spots = lampSpots(g);
    expect(spots.length).toBe(6);
    expect(spots.every((s) => !s.alongZ && (s.x + s.z) % 2 === 0)).toBe(true);
    expect(new Set(spots.map((s) => s.side)).size).toBe(2);
  });

  it('skips corners and junctions', () => {
    const g = new Grid(5, 5);
    // An L: (1,1)-(3,1) then down to (3,3). (3,1) is a corner.
    for (const [x, z] of [[1, 1], [2, 1], [3, 1], [3, 2], [3, 3]]) g.set(x, z, Tile.Road);
    const at = new Set(lampSpots(g).map((s) => `${s.x},${s.z}`));
    expect(at.has('3,1')).toBe(false);
    // A plus: the centre has four links.
    const p = new Grid(5, 5);
    for (let i = 0; i < 5; i++) {
      p.set(i, 2, Tile.Road);
      p.set(2, i, Tile.Road);
    }
    expect(lampSpots(p).some((s) => s.x === 2 && s.z === 2)).toBe(false);
  });
});
