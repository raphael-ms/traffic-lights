import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { restore, serialize } from '../src/game/save';
import { E, S, W } from '../src/sim/grid';
import { findPath } from '../src/sim/pathfind';
import { COSTS, World } from '../src/sim/world';

/** A rectangular loop: top road z=5 and bottom road z=9, joined at x=4 and x=12. */
function loop(): World {
  const w = new World(20, 20, 10000);
  const t: { x: number; z: number }[] = [];
  for (let x = 4; x <= 12; x++) t.push({ x, z: 5 }, { x, z: 9 });
  for (let z = 6; z <= 8; z++) t.push({ x: 4, z }, { x: 12, z });
  w.buildRoads(t);
  return w;
}

describe('one-way streets', () => {
  it('only straight two-lane roads qualify', () => {
    const w = loop();
    expect(w.canOneWay(8, 5)).toBe(true);
    expect(w.canOneWay(4, 5)).toBe(false); // corner
    expect(w.canOneWay(8, 7)).toBe(false); // not a road
    w.buildAvenues([{ x: 8, z: 9 }]);
    expect(w.canOneWay(8, 9)).toBe(false);
  });

  it('a drag points tiles along it and charges per new tile', () => {
    const w = loop();
    const before = w.money;
    const tiles = [5, 6, 7, 8].map((x) => ({ x, z: 5 }));
    expect(w.applyOneWay(tiles)).toBe(4);
    expect(w.money).toBe(before - 4 * COSTS.oneway);
    for (const t of tiles) expect(w.grid.oneWay.get(w.grid.idx(t.x, t.z))).toBe(E);
    // Reverse drag flips them for free.
    w.applyOneWay([...tiles].reverse());
    expect(w.grid.oneWay.get(w.grid.idx(6, 5))).toBe(W);
    expect(w.money).toBe(before - 4 * COSTS.oneway);
    // The same drag again turns them back to two-way.
    w.applyOneWay([...tiles].reverse());
    expect(w.grid.oneWay.size).toBe(0);
  });

  it('a click cycles the direction', () => {
    const w = loop();
    const idx = w.grid.idx(4, 7);
    w.applyOneWay([{ x: 4, z: 7 }]);
    expect(w.grid.oneWay.get(idx)).toBe(S);
    w.applyOneWay([{ x: 4, z: 7 }]);
    expect(w.grid.oneWay.get(idx)).toBe(0);
    w.applyOneWay([{ x: 4, z: 7 }]);
    expect(w.grid.oneWay.has(idx)).toBe(false);
  });

  it('routes go around instead of against the flow', () => {
    const w = loop();
    const g = w.grid;
    const a = g.idx(6, 5);
    const b = g.idx(10, 5);
    expect(findPath(g, a, b)!.length).toBe(5);
    w.applyOneWay([8, 7, 6, 5].map((x) => ({ x, z: 5 }))); // westbound on part of the top road
    const p = findPath(g, a, b)!;
    expect(p.length).toBeGreaterThan(5);
    expect(p).toContain(g.idx(8, 9)); // detours along the bottom road
    const back = findPath(g, b, a)!;
    expect(back.length).toBe(5);
  });

  it('is removed when the tile becomes a junction, and survives a save', () => {
    const w = loop();
    w.applyOneWay([{ x: 8, z: 5 }, { x: 9, z: 5 }]);
    w.buildRoads([{ x: 8, z: 4 }]);
    expect(w.grid.oneWay.has(w.grid.idx(8, 5))).toBe(false);
    expect(w.grid.oneWay.get(w.grid.idx(9, 5))).toBe(E);

    const game = new Game(w);
    const data = serialize(game);
    const fresh = new Game(new World(20, 20, 0));
    restore(fresh, data);
    expect([...fresh.world.grid.oneWay]).toEqual([[w.grid.idx(9, 5), E]]);
  });
});
