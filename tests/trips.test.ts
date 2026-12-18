import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { MIN_DEMAND, SUPPRESS_BELOW } from '../src/sim/trips';
import { World } from '../src/sim/world';

function setup() {
  const world = new World(20, 20, 5000, 7);
  const tiles = [];
  for (let x = 2; x <= 17; x++) tiles.push({ x, z: 10 });
  world.buildRoads(tiles);
  world.buildings.add('home', 3, 9);
  world.buildings.add('home', 4, 9);
  world.buildings.add('work', 16, 11);
  world.events.emit('buildingsChanged', undefined);
  const game = new Game(world);
  game.progression.growthInterval = () => Infinity; // freeze growth
  return { world, game };
}

describe('TripManager', () => {
  it('generates commutes that complete and earn money', () => {
    const { world, game } = setup();
    const before = world.money;
    for (let i = 0; i < 30 * 120; i++) game.update(1 / 30);
    expect(game.trips.stats.completed).toBeGreaterThan(3);
    expect(world.money).toBeGreaterThan(before);
    expect(game.trips.stats.flow).toBeGreaterThan(0.5);
  });

  it('does not route between disconnected networks', () => {
    const { world, game } = setup();
    const b = world.buildings.add('work', 10, 2)!;
    world.buildRoads([{ x: 10, z: 3 }, { x: 11, z: 3 }]);
    const home = world.buildings.list[0];
    expect(game.trips.request({ from: home.id, to: b.id, purpose: 'commute' })).toBe(false);
  });
});

describe('walking and destination choice', () => {
  it('walks short trips without spawning a vehicle', () => {
    const { world, game } = setup();
    const home = world.buildings.list[0];
    const shop = world.buildings.add('shop', 6, 11)!;
    world.events.emit('buildingsChanged', undefined);
    const before = game.trips.stats.walked;
    expect(game.trips.request({ from: home.id, to: shop.id, purpose: 'shop' })).toBe(true);
    expect(game.trips.stats.walked).toBe(before + 1);
    expect(game.trips.queued).toBe(0);
  });
});

describe('trip suppression', () => {
  it('residents skip car trips when flow is poor', () => {
    const { game } = setup();
    const stats = game.trips.stats;
    stats.flow = 1;
    expect(game.trips.demandFactor).toBe(1);
    stats.flow = SUPPRESS_BELOW;
    expect(game.trips.demandFactor).toBe(1);
    stats.flow = 0;
    expect(game.trips.demandFactor).toBe(MIN_DEMAND);
    stats.flow = SUPPRESS_BELOW / 2;
    expect(game.trips.demandFactor).toBeCloseTo((1 + MIN_DEMAND) / 2, 6);
  });
});
