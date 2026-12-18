import { describe, expect, it } from 'vitest';
import { Grid, Tile } from '../src/sim/grid';
import { findPath } from '../src/sim/pathfind';
import { TrafficSim } from '../src/sim/traffic';
import { Vehicle } from '../src/sim/vehicle';

function line(g: Grid, z: number, x0: number, x1: number) {
  for (let x = x0; x <= x1; x++) g.set(x, z, Tile.Road);
}
function col(g: Grid, x: number, z0: number, z1: number) {
  for (let z = z0; z <= z1; z++) g.set(x, z, Tile.Road);
}
function run(sim: TrafficSim, seconds: number) {
  for (let t = 0; t < seconds; t += 1 / 30) sim.step(1 / 30);
}

describe('TrafficSim', () => {
  it('drives a vehicle to its destination', () => {
    const g = new Grid(12, 3);
    line(g, 1, 0, 11);
    const arrived: Vehicle[] = [];
    const sim = new TrafficSim(g, { onArrive: (v) => arrived.push(v) });
    const path = findPath(g, g.idx(0, 1), g.idx(11, 1))!;
    expect(sim.spawn(path)).not.toBeNull();
    run(sim, 10);
    expect(arrived.length).toBe(1);
    expect(sim.vehicles.length).toBe(0);
  });

  it('refuses to spawn on top of another vehicle', () => {
    const g = new Grid(6, 3);
    line(g, 1, 0, 5);
    const sim = new TrafficSim(g);
    const path = findPath(g, g.idx(0, 1), g.idx(5, 1))!;
    expect(sim.spawn(path)).not.toBeNull();
    expect(sim.spawn(path)).toBeNull();
  });

  it('keeps following vehicles from overlapping', () => {
    const g = new Grid(30, 3);
    line(g, 1, 0, 29);
    const sim = new TrafficSim(g);
    const path = findPath(g, g.idx(0, 1), g.idx(29, 1))!;
    let spawned = 0;
    for (let i = 0; i < 300 && spawned < 6; i++) {
      if (sim.spawn(path)) spawned++;
      sim.step(1 / 30);
    }
    for (let i = 0; i < 120; i++) {
      sim.step(1 / 30);
      const vs = [...sim.vehicles].sort((a, b) => a.k + a.s - (b.k + b.s));
      for (let j = 1; j < vs.length; j++) {
        const d = vs[j].k + vs[j].s - (vs[j - 1].k + vs[j - 1].s);
        expect(d).toBeGreaterThan(0.29);
      }
    }
  });

  it('lets crossing traffic through an unsignalized junction', () => {
    const g = new Grid(11, 11);
    line(g, 5, 0, 10);
    col(g, 5, 0, 10);
    const arrived: Vehicle[] = [];
    const sim = new TrafficSim(g, { onArrive: (v) => arrived.push(v) });
    const ew = findPath(g, g.idx(0, 5), g.idx(10, 5))!;
    const ns = findPath(g, g.idx(5, 0), g.idx(5, 10))!;
    let spawned = 0;
    for (let i = 0; i < 30 * 30; i++) {
      if (i % 20 === 0 && spawned < 16) {
        if (sim.spawn(ew)) spawned++;
        if (sim.spawn(ns)) spawned++;
      }
      sim.step(1 / 30);
    }
    run(sim, 30);
    expect(arrived.length).toBe(spawned);
    expect(sim.vehicles.length).toBe(0);
  });

  it('never holds two conflicting reservations at once', () => {
    const g = new Grid(11, 11);
    line(g, 5, 0, 10);
    col(g, 5, 0, 10);
    const sim = new TrafficSim(g);
    const ew = findPath(g, g.idx(0, 5), g.idx(10, 5))!;
    const ns = findPath(g, g.idx(5, 0), g.idx(5, 10))!;
    const junction = g.idx(5, 5);
    for (let i = 0; i < 30 * 20; i++) {
      if (i % 15 === 0) {
        sim.spawn(ew);
        sim.spawn(ns);
      }
      sim.step(1 / 30);
      const st = sim.junctions.peek(junction);
      if (!st) continue;
      const axes = new Set([...st.committed.values()].map((c) => c.inDir % 2));
      expect(axes.size).toBeLessThanOrEqual(1);
    }
  });

  it('ends trips at the configured point and dwells at stops', () => {
    const g = new Grid(10, 3);
    line(g, 1, 0, 9);
    const stopped: number[] = [];
    const sim = new TrafficSim(g, { onStop: (v) => stopped.push(v.id) });
    const path = findPath(g, g.idx(0, 1), g.idx(9, 1))!;
    const v = sim.spawn(path, { stops: [{ k: 4, duration: 2 }] })!;
    run(sim, 3);
    expect(stopped).toEqual([v.id]);
    expect(v.k).toBe(4);
  });
});
