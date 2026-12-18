import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { isValidSave, restore, serialize } from '../src/game/save';
import { World } from '../src/sim/world';

function build(): Game {
  const world = new World(64, 16, 9000, 42);
  const game = new Game(world);
  game.progression.setStage(2);
  const tiles = [];
  for (let x = 20; x <= 40; x++) tiles.push({ x, z: 30 });
  for (let z = 25; z <= 35; z++) tiles.push({ x: 30, z });
  world.buildRoads(tiles);
  world.placeSignal(30, 30);
  world.signals.get(world.grid.idx(30, 30))!.setGreen(1, 14);
  world.placeStop(25, 30, 'bus');
  world.placeStop(35, 30, 'taxi');
  world.buildings.add('home', 22, 29, 2, 7);
  world.buildings.add('work', 33, 31, 3, 9);
  return game;
}

describe('save / load', () => {
  it('round-trips the city', () => {
    const a = build();
    const data = JSON.parse(JSON.stringify(serialize(a)));
    expect(isValidSave(data)).toBe(true);

    const b = new Game(new World(64, 16, 0, 42));
    expect(restore(b, data)).toBe(true);
    const wa = a.world;
    const wb = b.world;
    expect(Array.from(wb.grid.tiles)).toEqual(Array.from(wa.grid.tiles));
    expect(wb.money).toBeCloseTo(wa.money, 1);
    expect(wb.buildings.list.map((x) => [x.kind, x.x, x.z, x.level, x.facing])).toEqual(
      wa.buildings.list.map((x) => [x.kind, x.x, x.z, x.level, x.facing]),
    );
    expect(wb.signals.get(wb.grid.idx(30, 30))!.green).toEqual([8, 14]);
    expect([...wb.stops]).toEqual([...wa.stops]);
    expect(b.progression.stage.name).toBe('City');
    expect(b.progression.unlocked.has('bus')).toBe(true);
    expect(b.progression.unlocked.has('taxi')).toBe(true);
    expect(b.transit.lines.length).toBe(0); // one bus stop only
    expect(b.hail.idle.size).toBe(1);
  });

  it('compresses roads as runs', () => {
    const data = serialize(build());
    expect(data.roads.length).toBeLessThan(30);
  });

  it('rejects junk', () => {
    expect(isValidSave(null)).toBe(false);
    expect(isValidSave({ v: 99 })).toBe(false);
  });
});
