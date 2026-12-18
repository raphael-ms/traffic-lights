import { describe, expect, it } from 'vitest';
import { BuildingStore } from '../src/sim/buildings';
import { E, Grid, Tile } from '../src/sim/grid';
import { growStep, growthCandidates, nextKind } from '../src/sim/growth';
import { Rng } from '../src/sim/rng';

describe('BuildingStore', () => {
  it('marks tiles and detects road access', () => {
    const g = new Grid(8, 8);
    const s = new BuildingStore(g);
    const b = s.add('home', 2, 2)!;
    expect(g.get(2, 2)).toBe(Tile.Building);
    expect(b.facing).toBe(-1);
    g.set(3, 2, Tile.Road);
    s.updateAllAccess();
    expect(b.facing).toBe(E);
    expect(s.accessTile(b)).toEqual({ x: 3, z: 2 });
  });

  it('refuses occupied tiles', () => {
    const g = new Grid(8, 8);
    const s = new BuildingStore(g);
    s.add('home', 1, 1);
    expect(s.add('work', 1, 1)).toBeNull();
  });

  it('frees the tile on removal', () => {
    const g = new Grid(8, 8);
    const s = new BuildingStore(g);
    const b = s.add('shop', 1, 1)!;
    s.remove(b);
    expect(g.get(1, 1)).toBe(Tile.Empty);
    expect(s.at(1, 1)).toBeUndefined();
  });
});

describe('growth', () => {
  it('needs homes first, then jobs', () => {
    const rng = new Rng(1);
    expect(nextKind(0, 0, 0, rng)).toBe('home');
    expect(nextKind(40, 0, 100, rng)).toBe('work');
    expect(nextKind(10, 40, 100, rng)).toBe('home');
  });

  it('only grows next to roads', () => {
    const g = new Grid(10, 10);
    expect(growthCandidates(g)).toEqual([]);
    g.set(5, 5, Tile.Road);
    expect(growthCandidates(g).length).toBe(4);
  });

  it('places a connected building', () => {
    const g = new Grid(10, 10);
    for (let x = 0; x < 10; x++) g.set(x, 5, Tile.Road);
    const s = new BuildingStore(g);
    expect(growStep(g, s, new Rng(3), 7)).toBe(true);
    expect(s.list.length).toBe(1);
    expect(s.list[0].facing).not.toBe(-1);
  });
});
