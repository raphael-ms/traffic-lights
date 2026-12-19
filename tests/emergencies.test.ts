import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { ON_TIME_BONUS } from '../src/sim/emergencies';
import { E, N } from '../src/sim/grid';
import { Junctions } from '../src/sim/junctions';
import { TrafficSignal } from '../src/sim/signal';
import { Vehicle } from '../src/sim/vehicle';
import { World } from '../src/sim/world';

function setup() {
  const world = new World(32, 32, 5000, 7);
  const tiles = [];
  for (let x = 2; x <= 29; x++) tiles.push({ x, z: 10 });
  world.buildRoads(tiles);
  world.buildings.add('home', 25, 9, 1);
  world.events.emit('buildingsChanged', undefined);
  const game = new Game(world);
  game.progression.growthInterval = () => Infinity;
  game.trips.rateScale = 0;
  return { world, game };
}

describe('Emergencies', () => {
  it('stays quiet in the Village', () => {
    const { game } = setup();
    game.emergencies.nextAt = 0.5;
    for (let i = 0; i < 30 * 3; i++) game.update(1 / 30);
    expect(game.emergencies.current).toBeNull();
  });

  it('sends an ambulance that pays a bonus when it arrives on time', () => {
    const { world, game } = setup();
    game.progression.advance();
    const e = game.emergencies.dispatch(0)!;
    expect(e).not.toBeNull();
    expect(e.vehicle?.kind).toBe('ambulance');
    expect(e.target).toBeGreaterThan(0);
    const before = world.money;
    for (let i = 0; i < 30 * 60 && game.emergencies.current; i++) game.update(1 / 30);
    expect(game.emergencies.current).toBeNull();
    expect(game.emergencies.stats.onTime).toBe(1);
    expect(world.money).toBeGreaterThanOrEqual(before + ON_TIME_BONUS - 50);
  });

  it('counts a call as late when its ambulance disappears', () => {
    const { world, game } = setup();
    game.progression.advance();
    const e = game.emergencies.dispatch(0)!;
    game.traffic.remove(e.vehicle!);
    game.emergencies.sweep(10);
    expect(game.emergencies.current).toBeNull();
    expect(game.emergencies.stats.late).toBe(1);
    expect(world.money).toBeGreaterThan(0);
  });
});

describe('Ambulance priority', () => {
  const vehicle = (kind: Vehicle['kind']) => ({ id: kind === 'car' ? 1 : 2, kind, waitStart: -1 }) as unknown as Vehicle;

  it('runs a red light that stops a car', () => {
    const j = new Junctions();
    const sig = new TrafficSignal([10, 10]);
    j.setSignal(5, sig);
    // Axis 0 (north/south) is green first, so east-west traffic faces red.
    expect(sig.allows(E)).toBe(false);
    expect(j.check(vehicle('car'), 5, E, E, 0)).toBe('signal');
    expect(j.check(vehicle('ambulance'), 5, E, E, 0)).toBe('ok');
  });

  it('still waits for crossing traffic already in the junction', () => {
    const j = new Junctions();
    j.setSignal(5, new TrafficSignal([10, 10]));
    const car = vehicle('car');
    j.commit(car, 5, N, N);
    expect(j.check(vehicle('ambulance'), 5, E, E, 0)).toBe('conflict');
  });
});

describe('Emergency stats in saves', async () => {
  const { serialize, restore } = await import('../src/game/save');
  it('round-trips the response record', () => {
    const { world, game } = setup();
    Object.assign(game.emergencies.stats, { calls: 6, onTime: 4, late: 2, totalResponse: 150 });
    const data = serialize(game);
    const world2 = new World(32, 32, 5000, 7);
    const game2 = new Game(world2);
    expect(restore(game2, JSON.parse(JSON.stringify(data)))).toBe(true);
    expect(game2.emergencies.stats).toEqual({ calls: 6, onTime: 4, late: 2, totalResponse: 150 });
    expect(world.money).toBeGreaterThan(0);
  });
});
