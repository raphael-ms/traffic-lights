import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { MAX_SAMPLES, SAMPLE_EVERY } from '../src/game/history';
import { World } from '../src/sim/world';

describe('History', () => {
  it('samples every few seconds and keeps a bounded window', () => {
    const g = new Game(new World(32, 16, 1000));
    g.history.update(SAMPLE_EVERY * 0.5);
    expect(g.history.samples.length).toBe(0);
    g.history.update(SAMPLE_EVERY * 0.6);
    expect(g.history.samples.length).toBe(1);
    for (let i = 0; i < MAX_SAMPLES + 20; i++) g.history.update(SAMPLE_EVERY);
    expect(g.history.samples.length).toBe(MAX_SAMPLES);
  });

  it('splits completed trips by mode', () => {
    const g = new Game(new World(32, 16, 1000));
    g.trips.stats.completed = 10;
    g.trips.stats.walked = 2;
    g.transit.stats.riders = 3;
    expect(g.history.modes()).toEqual({ car: 5, bus: 3, taxi: 0, rideshare: 0, walk: 2 });
  });
});
