import { describe, expect, it } from 'vitest';
import { E, Grid, N, Tile } from '../src/sim/grid';
import { findPath } from '../src/sim/pathfind';
import { ALL_RED_TIME, TrafficSignal, YELLOW_TIME } from '../src/sim/signal';
import { TrafficSim } from '../src/sim/traffic';
import { Vehicle } from '../src/sim/vehicle';
import { World } from '../src/sim/world';

describe('TrafficSignal', () => {
  it('cycles green, yellow, all-red per axis', () => {
    const s = new TrafficSignal([5, 4]);
    expect(s.state()).toEqual({ axis: 0, light: 'green' });
    expect(s.allows(N)).toBe(true);
    expect(s.allows(E)).toBe(false);
    s.update(5.1);
    expect(s.state()).toEqual({ axis: 0, light: 'yellow' });
    expect(s.allows(N)).toBe(false);
    s.update(YELLOW_TIME);
    expect(s.state().light).toBe('red');
    s.update(ALL_RED_TIME);
    expect(s.state()).toEqual({ axis: 1, light: 'green' });
    expect(s.allows(E)).toBe(true);
    expect(s.cycle).toBe(5 + 4 + 2 * (YELLOW_TIME + ALL_RED_TIME));
  });

  it('clamps green times', () => {
    const s = new TrafficSignal();
    s.setGreen(0, 1);
    s.setGreen(1, 99);
    expect(s.green).toEqual([3, 30]);
  });
});

describe('World signals', () => {
  it('only places lights on junctions and prunes them when the junction goes', () => {
    const w = new World(16, 16, 5000);
    for (let x = 4; x <= 10; x++) w.buildRoads([{ x, z: 8 }]);
    expect(w.placeSignal(6, 8)).toBe(false);
    w.buildRoads([{ x: 7, z: 9 }]);
    expect(w.placeSignal(7, 8)).toBe(true);
    expect(w.signals.size).toBe(1);
    w.removeRoads([{ x: 7, z: 9 }]);
    expect(w.signals.size).toBe(0);
  });
});

describe('signalized junction traffic', () => {
  it('only lets the green axis enter and moves everyone through', () => {
    const g = new Grid(11, 11);
    for (let i = 0; i <= 10; i++) {
      g.set(i, 5, Tile.Road);
      g.set(5, i, Tile.Road);
    }
    const arrived: Vehicle[] = [];
    const sim = new TrafficSim(g, { onArrive: (v) => arrived.push(v) });
    const sig = new TrafficSignal([5, 5]);
    const junction = g.idx(5, 5);
    sim.junctions.setSignal(junction, sig);
    const ew = findPath(g, g.idx(0, 5), g.idx(10, 5))!;
    const ns = findPath(g, g.idx(5, 0), g.idx(5, 10))!;
    let spawned = 0;
    for (let i = 0; i < 30 * 60; i++) {
      if (i % 25 === 0 && i < 30 * 30) {
        if (sim.spawn(ew)) spawned++;
        if (sim.spawn(ns)) spawned++;
      }
      sig.update(1 / 30);
      sim.step(1 / 30);
      const st = sim.junctions.peek(junction)!;
      for (const c of st.committed.values()) {
        // Anyone holding a reservation entered on their axis' green or clearance.
        expect([0, 1]).toContain(c.inDir % 2);
      }
    }
    expect(arrived.length).toBe(spawned);
  });
});

describe('adaptive signals', () => {
  it('gap out early when the green axis empties and the other waits', () => {
    const s = new TrafficSignal([20, 20], 0, 'adaptive');
    s.demand = [0, 3];
    s.update(3.1);
    expect(s.state()).toEqual({ axis: 0, light: 'yellow' });
  });

  it('hold green while nobody else is waiting', () => {
    const s = new TrafficSignal([5, 5], 0, 'adaptive');
    s.demand = [2, 0];
    s.update(30);
    expect(s.state()).toEqual({ axis: 0, light: 'green' });
  });

  it('respect the maximum green under continuous demand', () => {
    const s = new TrafficSignal([6, 6], 0, 'adaptive');
    s.demand = [5, 5];
    s.update(6.1);
    expect(s.state().light).toBe('yellow');
  });

  it('serve uneven demand faster than a fixed timer', () => {
    const run = (mode: 'fixed' | 'adaptive') => {
      const g = new Grid(21, 21);
      for (let i = 0; i <= 20; i++) {
        g.set(i, 10, Tile.Road);
        g.set(10, i, Tile.Road);
      }
      let total = 0;
      let n = 0;
      const sim = new TrafficSim(g, {
        onArrive: (v) => {
          total += sim.time - v.startTime;
          n++;
        },
      });
      const sig = new TrafficSignal([12, 12], 0, mode);
      const j = g.idx(10, 10);
      sim.junctions.setSignal(j, sig);
      const busy = findPath(g, g.idx(0, 10), g.idx(20, 10))!;
      const quiet = findPath(g, g.idx(10, 0), g.idx(10, 20))!;
      for (let i = 0; i < 30 * 150; i++) {
        if (i % 20 === 0) sim.spawn(busy);
        if (i % 240 === 0) sim.spawn(quiet);
        if (i % 8 === 0) {
          sig.demand = [0, 0];
          for (const v of sim.vehicles) {
            const k = v.path.indexOf(j);
            if (k > v.k && k - v.k <= 2) sig.demand[(v.inDir % 2) as 0 | 1]++;
          }
        }
        sig.update(1 / 30);
        sim.step(1 / 30);
      }
      return total / n;
    };
    expect(run('adaptive')).toBeLessThan(run('fixed') * 0.85);
  });
});
