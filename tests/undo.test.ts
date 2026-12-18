import { describe, expect, it } from 'vitest';
import { UNDO_WINDOW, UndoStack } from '../src/game/undo';
import { Tile } from '../src/sim/grid';
import { World } from '../src/sim/world';

function setup() {
  const world = new World(20, 20, 10000);
  let t = 0;
  const undo = new UndoStack(world, () => t);
  const act = (f: () => void) => {
    undo.begin();
    f();
    undo.commit();
  };
  return { world, undo, act, tick: (s: number) => (t += s) };
}

const row = (z: number, a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => ({ x: a + i, z }));

describe('UndoStack', () => {
  it('undoes a road build with a full refund', () => {
    const { world, undo, act } = setup();
    act(() => world.buildRoads(row(5, 2, 8)));
    expect(world.money).toBe(10000 - 7 * 10);
    expect(undo.undo()).toBe(true);
    expect(world.money).toBe(10000);
    expect(world.grid.isRoad(4, 5)).toBe(false);
    expect(undo.undo()).toBe(false);
  });

  it('undoes a bulldoze, taking the refund back', () => {
    const { world, undo, act } = setup();
    act(() => world.buildRoads([...row(5, 2, 8), { x: 5, z: 4 }, { x: 5, z: 6 }]));
    act(() => world.placeSignal(5, 5));
    const sig = world.signals.get(world.grid.idx(5, 5))!;
    sig.setGreen(0, 20);
    const before = world.money;
    act(() => world.removeRoads(row(5, 2, 8)));
    expect(world.signals.size).toBe(0);
    undo.undo();
    expect(world.money).toBe(before);
    expect(world.grid.isRoad(5, 5)).toBe(true);
    expect(world.signals.get(world.grid.idx(5, 5))!.green[0]).toBe(20);
  });

  it('ignores no-op actions and never paves over new buildings', () => {
    const { world, undo, act } = setup();
    act(() => world.placeSignal(1, 1)); // fails: not a junction
    expect(undo.size).toBe(0);
    act(() => world.buildRoads(row(5, 2, 8)));
    act(() => world.removeRoads(row(5, 2, 8)));
    world.buildings.add('home', 3, 5);
    undo.undo();
    expect(world.grid.get(3, 5)).toBe(Tile.Building);
    expect(world.grid.isRoad(4, 5)).toBe(true);
  });

  it('only undoes recent actions', () => {
    const { world, undo, act, tick } = setup();
    act(() => world.buildRoads(row(5, 2, 8)));
    tick(UNDO_WINDOW + 1);
    expect(undo.undo()).toBe(false);
    expect(world.grid.isRoad(4, 5)).toBe(true);
  });
});
