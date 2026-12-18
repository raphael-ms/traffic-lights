import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { TAXIS_PER_STAND } from '../src/sim/hail';
import { World } from '../src/sim/world';

function setup() {
  const world = new World(40, 40, 50000, 5);
  const tiles = [];
  for (let x = 8; x <= 32; x++) tiles.push({ x, z: 20 });
  world.buildRoads(tiles);
  const game = new Game(world);
  world.grid.unlockCentered(40);
  game.progression.growthInterval = () => Infinity;
  game.trips.rateScale = 0;
  const home = world.buildings.add('home', 10, 19)!;
  const work = world.buildings.add('work', 30, 21)!;
  world.events.emit('buildingsChanged', undefined);
  return { world, game, home, work };
}

function run(game: Game, seconds: number) {
  for (let i = 0; i < seconds * 30; i++) game.update(1 / 30);
}

describe('taxis', () => {
  it('dispatch from a stand, complete the trip and return', () => {
    const { world, game, home, work } = setup();
    game.progression.unlocked.add('taxi');
    world.placeStop(13, 20, 'taxi');
    const stand = world.grid.idx(13, 20);
    expect(game.hail.idle.get(stand)).toBe(TAXIS_PER_STAND);
    let ok = false;
    for (let i = 0; i < 30 && !ok; i++) ok = game.hail.chooseTaxi({ from: home.id, to: work.id, purpose: 'commute' }, home, work);
    expect(ok).toBe(true);
    expect(game.hail.idle.get(stand)).toBe(TAXIS_PER_STAND - 1);
    game.update(1 / 30);
    expect(game.traffic.vehicles.some((v) => v.kind === 'taxi')).toBe(true);
    run(game, 60);
    expect(game.hail.stats.taxiRides).toBe(1);
    expect(game.hail.idle.get(stand)).toBe(TAXIS_PER_STAND);
  });

  it('are unavailable when locked or out of range', () => {
    const { world, game, home, work } = setup();
    world.placeStop(30, 20, 'taxi');
    expect(game.hail.chooseTaxi({ from: home.id, to: work.id, purpose: 'commute' }, home, work)).toBe(false);
    game.progression.unlocked.add('taxi');
    for (let i = 0; i < 20; i++) {
      expect(game.hail.chooseTaxi({ from: home.id, to: work.id, purpose: 'commute' }, home, work)).toBe(false);
    }
  });
});

describe('ride-hail', () => {
  it('stops shorter at a zone than at the curb', () => {
    const { world, game, home, work } = setup();
    game.progression.unlocked.add('rideshare');
    const dwellFor = () => {
      for (let i = 0; i < 50; i++) {
        if (game.hail.chooseRide({ from: home.id, to: work.id, purpose: 'commute' }, home, work)) break;
      }
      game.update(1 / 30);
      const v = game.traffic.vehicles.find((x) => x.kind === 'rideshare');
      const d = v?.stops[0]?.duration ?? -1;
      game.traffic.clear();
      return d;
    };
    const curb = dwellFor();
    world.placeStop(11, 20, 'rideshare');
    const zone = dwellFor();
    expect(curb).toBeGreaterThan(zone);
    expect(zone).toBeGreaterThan(0);
  });

  it('completes trips', () => {
    const { game, home, work } = setup();
    game.progression.unlocked.add('rideshare');
    for (let i = 0; i < 50; i++) {
      if (game.hail.chooseRide({ from: home.id, to: work.id, purpose: 'commute' }, home, work)) break;
    }
    run(game, 60);
    expect(game.hail.stats.rideshareRides).toBe(1);
  });
});
