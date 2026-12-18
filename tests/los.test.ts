import { describe, expect, it } from 'vitest';
import { Grid, Tile } from '../src/sim/grid';
import { levelOfService } from '../src/sim/los';
import { findPath } from '../src/sim/pathfind';
import { TrafficSignal } from '../src/sim/signal';
import { TrafficSim } from '../src/sim/traffic';

describe('levelOfService', () => {
  it('grades delay from A to F', () => {
    expect(levelOfService(0)).toBe('A');
    expect(levelOfService(2.5)).toBe('A');
    expect(levelOfService(4)).toBe('B');
    expect(levelOfService(8)).toBe('C');
    expect(levelOfService(12)).toBe('D');
    expect(levelOfService(18)).toBe('E');
    expect(levelOfService(60)).toBe('F');
  });
});

describe('junction delay', () => {
  function cross() {
    const g = new Grid(11, 11);
    for (let i = 0; i <= 10; i++) {
      g.set(i, 5, Tile.Road);
      g.set(5, i, Tile.Road);
    }
    const sim = new TrafficSim(g, {});
    return { g, sim, junction: g.idx(5, 5), path: findPath(g, g.idx(0, 5), g.idx(10, 5))! };
  }

  it('is near zero through an empty junction', () => {
    const { sim, junction, path } = cross();
    sim.spawn(path);
    for (let i = 0; i < 30 * 10; i++) sim.step(1 / 30);
    expect(sim.junctionDelay.get(junction)).toBeLessThan(0.5);
  });

  it('grows when a red light holds traffic', () => {
    const { sim, junction, path } = cross();
    // East–west starts red for the north–south green, then gets its turn.
    const sig = new TrafficSignal([12, 6]);
    sim.junctions.setSignal(junction, sig);
    sim.spawn(path);
    for (let i = 0; i < 30 * 30; i++) {
      sig.update(1 / 30);
      sim.step(1 / 30);
    }
    expect(sim.junctionDelay.get(junction)).toBeGreaterThan(5);
  });
});
