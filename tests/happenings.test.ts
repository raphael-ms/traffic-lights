import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { HAPPENING_DURATION, HAPPENING_WRAP_UP, VISITOR_BONUS } from '../src/sim/happenings';
import { STADIUM_EVERY, isStadium } from '../src/sim/buildings';
import { World } from '../src/sim/world';

function setup() {
  const world = new World(24, 24, 5000, 3);
  const tiles = [];
  for (let x = 2; x <= 21; x++) tiles.push({ x, z: 10 });
  world.buildRoads(tiles);
  for (let x = 3; x <= 8; x++) world.buildings.add('home', x, 9, 2);
  world.buildings.add('work', 20, 11);
  world.events.emit('buildingsChanged', undefined);
  const game = new Game(world);
  game.progression.growthInterval = () => Infinity;
  game.trips.rateScale = 0; // only event trips
  return { world, game };
}

describe('Happenings', () => {
  it('stays quiet in the Village', () => {
    const { game } = setup();
    game.happenings.nextAt = 1;
    for (let i = 0; i < 30 * 3; i++) game.update(1 / 30);
    expect(game.happenings.current).toBeNull();
  });

  it('sends a crowd to the venue, then pays for arrivals', () => {
    const { world, game } = setup();
    const messages: string[] = [];
    world.events.on('message', (m) => messages.push(m.text));
    const h = game.happenings.start(game.traffic.time)!;
    expect(h).not.toBeNull();
    expect(world.buildings.list.find((b) => b.id === h.venue)!.kind).toBe('work');
    const moneyBefore = world.money;
    const steps = 30 * (HAPPENING_DURATION + HAPPENING_WRAP_UP + 1);
    let maxCars = 0;
    for (let i = 0; i < steps; i++) {
      game.update(1 / 30);
      maxCars = Math.max(maxCars, game.traffic.vehicles.length);
    }
    expect(game.happenings.current).toBeNull();
    expect(h.requested).toBeGreaterThan(15);
    expect(maxCars).toBeGreaterThan(2);
    expect(h.arrived).toBeGreaterThan(h.requested * 0.6);
    expect(world.money - moneyBefore).toBeGreaterThanOrEqual(h.arrived * VISITOR_BONUS);
    expect(messages.some((t) => t.includes('is over'))).toBe(true);
  });

  it('calls the event off when nobody can reach the venue', () => {
    const { world, game } = setup();
    const venue = world.buildings.add('shop', 12, 3)!; // no road access
    world.buildings.list.find((b) => b.kind === 'work')!.facing = -1;
    expect(venue.facing).toBe(-1);
    expect(game.happenings.start(0)).toBeNull();
  });

  it('holds big games only at stadiums, and most events there', () => {
    const { world, game } = setup();
    const stadium = world.buildings.add('work', 19, 11, 2, STADIUM_EVERY * 3)!;
    expect(isStadium(stadium)).toBe(true);
    let atStadium = 0;
    for (let i = 0; i < 40; i++) {
      const h = game.happenings.start(0)!;
      if (h.venue === stadium.id) atStadium++;
      else expect(h.kind).not.toBe('match');
      game.happenings.current = null;
    }
    expect(atStadium).toBeGreaterThan(20);
  });

  it('only makes denser workplaces into stadiums', () => {
    const b = { id: 1, kind: 'work' as const, x: 0, z: 0, level: 1, facing: -1 as const, variant: 0 };
    expect(isStadium(b)).toBe(false);
    expect(isStadium({ ...b, level: 2 })).toBe(true);
    expect(isStadium({ ...b, level: 2, kind: 'shop' })).toBe(false);
    expect(isStadium({ ...b, level: 3, variant: 1 })).toBe(false);
  });
});
