import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { HOLD_TIME, STAGES } from '../src/game/progression';
import { World } from '../src/sim/world';

describe('Progression', () => {
  it('starts as a village with the starting area unlocked', () => {
    const w = new World(64, 10, 1000);
    const g = new Game(w);
    expect(g.progression.stage.name).toBe('Village');
    expect(w.grid.unlocked.maxX - w.grid.unlocked.minX).toBe(STAGES[0].area);
    expect(g.city.maxLevel).toBe(1);
  });

  it('advances after goals hold, unlocking land, density and transit', () => {
    const w = new World(64, 10, 1000);
    const g = new Game(w);
    const p = g.progression;
    p.goals = () => ({ population: { have: 999, need: 60 }, flow: { have: 1, need: 0.6 }, hold: 0 });
    for (let t = 0; t < HOLD_TIME + 1; t += 0.5) p.update(0.5);
    expect(p.stage.name).toBe('Town');
    expect(w.grid.unlocked.maxX - w.grid.unlocked.minX).toBe(STAGES[1].area);
    expect(g.city.maxLevel).toBe(2);
    expect(p.unlocked.has('bus')).toBe(true);
    expect(w.money).toBeGreaterThanOrEqual(1000 + STAGES[1].grant - 100);
  });

  it('pauses growth when traffic flow collapses', () => {
    const w = new World(64, 10, 1000);
    const g = new Game(w);
    g.trips.stats.flow = 0.2;
    expect(g.progression.growthInterval()).toBe(Infinity);
    g.trips.stats.flow = 1;
    expect(g.progression.growthInterval()).toBeLessThan(5);
  });

  it('charges upkeep for roads', () => {
    const w = new World(64, 20, 1000);
    const g = new Game(w);
    const tiles = [];
    for (let x = 25; x < 40; x++) tiles.push({ x, z: 30 });
    w.buildRoads(tiles);
    const before = w.money;
    g.progression.update(10);
    expect(w.money).toBeLessThan(before);
  });
});
