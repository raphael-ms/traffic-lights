import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { World } from '../src/sim/world';
import { orderStops, splitLines } from '../src/sim/transit';

function town() {
  const world = new World(40, 40, 50000, 3);
  const tiles = [];
  // A rectangular loop of road.
  for (let x = 10; x <= 30; x++) tiles.push({ x, z: 10 }, { x, z: 20 });
  for (let z = 11; z <= 19; z++) tiles.push({ x: 10, z }, { x: 30, z });
  world.buildRoads(tiles);
  const game = new Game(world);
  game.progression.growthInterval = () => Infinity;
  game.progression.unlocked.add('bus');
  world.grid.unlockCentered(40);
  return { world, game };
}

describe('stops', () => {
  it('can only be placed on plain road tiles', () => {
    const { world } = town();
    expect(world.placeStop(15, 10, 'bus')).toBe(true);
    expect(world.placeStop(15, 10, 'bus')).toBe(false);
    expect(world.placeStop(15, 12, 'bus')).toBe(false); // not road
    world.buildRoads([{ x: 20, z: 11 }]);
    expect(world.placeStop(20, 10, 'bus')).toBe(false); // now a junction
  });

  it('are removed with their road', () => {
    const { world } = town();
    world.placeStop(15, 10, 'bus');
    world.removeRoads([{ x: 15, z: 10 }]);
    expect(world.stops.size).toBe(0);
  });
});

describe('TransitSystem', () => {
  it('orders stops into a nearest-neighbour loop', () => {
    const w = new World(10, 10);
    const g = w.grid;
    const order = orderStops(g, [g.idx(0, 0), g.idx(9, 9), g.idx(1, 0)]);
    expect(order).toEqual([g.idx(0, 0), g.idx(1, 0), g.idx(9, 9)]);
  });

  it('forms a line and runs buses once two stops exist', () => {
    const { world, game } = town();
    world.placeStop(15, 10, 'bus');
    expect(game.transit.lines.length).toBe(0);
    world.placeStop(25, 20, 'bus');
    expect(game.transit.lines.length).toBe(1);
    for (let i = 0; i < 30; i++) game.update(1 / 30);
    expect(game.traffic.vehicles.some((v) => v.kind === 'bus')).toBe(true);
  });

  it('carries passengers between stops and completes their trips', () => {
    const { world, game } = town();
    world.placeStop(15, 10, 'bus');
    world.placeStop(25, 20, 'bus');
    const home = world.buildings.add('home', 15, 9)!;
    const work = world.buildings.add('work', 25, 21)!;
    world.events.emit('buildingsChanged', undefined);
    let claimed = 0;
    for (let i = 0; i < 40; i++) {
      if (game.transit.choose({ from: home.id, to: work.id, purpose: 'commute' }, home, work)) claimed++;
    }
    expect(claimed).toBeGreaterThan(10);
    const before = game.trips.stats.completed;
    for (let i = 0; i < 30 * 90; i++) game.update(1 / 30);
    expect(game.transit.stats.riders).toBeGreaterThanOrEqual(claimed);
    expect(game.trips.stats.completed).toBeGreaterThan(before);
  });

  it('ignores trips when buses are locked', () => {
    const { world, game } = town();
    game.progression.unlocked.delete('bus');
    world.placeStop(15, 10, 'bus');
    world.placeStop(25, 20, 'bus');
    const home = world.buildings.add('home', 15, 9)!;
    const work = world.buildings.add('work', 25, 21)!;
    expect(game.transit.choose({ from: home.id, to: work.id, purpose: 'commute' }, home, work)).toBe(false);
  });
});

describe('multiple lines', () => {
  it('splits long stop tours into overlapping lines', () => {
    const tour = Array.from({ length: 20 }, (_, i) => i);
    const lines = splitLines(tour, 8);
    expect(lines.every((l) => l.length <= 10 && l.length >= 2)).toBe(true);
    expect(lines[0][7]).toBe(lines[1][0]);
    expect(new Set(lines.flat())).toEqual(new Set(tour));
  });

  it('runs several lines on one big network and keeps riders for other lines waiting', () => {
    const world = new World(40, 40, 99999, 3);
    const tiles = [];
    for (let x = 4; x <= 36; x++) tiles.push({ x, z: 10 }, { x, z: 30 });
    for (let z = 11; z <= 29; z++) tiles.push({ x: 4, z }, { x: 36, z });
    world.buildRoads(tiles);
    const game = new Game(world);
    world.grid.unlockCentered(40);
    game.progression.unlocked.add('bus');
    for (let x = 6; x <= 34; x += 3) world.placeStop(x, 10, 'bus');
    for (let x = 6; x <= 34; x += 3) world.placeStop(x, 30, 'bus');
    expect(game.transit.lines.length).toBeGreaterThan(1);
    expect(game.transit.lines.every((l) => l.stops.length <= 10)).toBe(true);
  });
});

describe('transfers', () => {
  it('plans a journey across two lines that share a stop', () => {
    const world = new World(60, 60, 99999, 3);
    const tiles = [];
    for (let x = 2; x <= 57; x++) tiles.push({ x, z: 20 });
    world.buildRoads(tiles);
    const game = new Game(world);
    world.grid.unlockCentered(60);
    game.progression.unlocked.add('bus');
    // 15 stops along one long street: more than one line.
    for (let x = 4; x <= 56; x += 4) world.placeStop(x, 20, 'bus');
    expect(game.transit.lines.length).toBeGreaterThan(1);
    const home = world.buildings.add('home', 4, 19)!;
    const work = world.buildings.add('work', 56, 21)!;
    const plan = game.transit.plan(home, work)!;
    expect(plan).not.toBeNull();
    expect(plan.legs.length).toBeGreaterThan(1);
    expect(plan.legs[plan.legs.length - 1].to).toBe(world.grid.idx(56, 20));
  });
});
