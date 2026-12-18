import { describe, expect, it } from 'vitest';
import { COSTS, World } from '../src/sim/world';
import { Grid, Tile } from '../src/sim/grid';
import { findPath } from '../src/sim/pathfind';
import { TrafficSim } from '../src/sim/traffic';
import { TrafficSignal } from '../src/sim/signal';
import { LANE_OFFSETS, laneCurve, sampleCurve } from '../src/sim/lanes';
import { N } from '../src/sim/grid';

describe('avenue lanes', () => {
  it('lane-change curves move between lane offsets', () => {
    const c = laneCurve(N, N, 1, 2);
    const p = { x: 0, z: 0 };
    sampleCurve(c, 0, p);
    expect(p.x).toBeCloseTo(LANE_OFFSETS[1]);
    sampleCurve(c, c.length, p);
    expect(p.x).toBeCloseTo(LANE_OFFSETS[2]);
  });
});

describe('World avenues', () => {
  it('upgrades existing roads and builds new ones', () => {
    const w = new World(20, 20, 10000);
    w.buildRoads([{ x: 5, z: 5 }]);
    const before = w.money;
    expect(w.buildAvenues([{ x: 5, z: 5 }, { x: 6, z: 5 }])).toBe(2);
    expect(w.money).toBe(before - COSTS.avenue - (COSTS.road + COSTS.avenue));
    expect(w.avenues.size).toBe(2);
    expect(w.grid.isRoad(6, 5)).toBe(true);
    w.removeRoads([{ x: 6, z: 5 }]);
    expect(w.avenues.size).toBe(1);
  });
});

/** Cars through a signalized cross where the busy street is a road or an avenue. */
function throughput(avenue: boolean): { arrived: number; avgTime: number } {
  const g = new Grid(31, 11);
  for (let x = 0; x <= 30; x++) g.set(x, 5, Tile.Road);
  for (let z = 0; z <= 10; z++) g.set(15, z, Tile.Road);
  let arrived = 0;
  let total = 0;
  const sim = new TrafficSim(g, {
    onArrive: (v) => {
      arrived++;
      total += sim.time - v.startTime;
    },
  });
  if (avenue) for (let x = 0; x <= 30; x++) sim.avenues.add(g.idx(x, 5));
  const sig = new TrafficSignal([14, 6]);
  sim.junctions.setSignal(g.idx(15, 5), sig);
  const routes = [findPath(g, g.idx(0, 5), g.idx(30, 5))!, findPath(g, g.idx(30, 5), g.idx(0, 5))!];
  const cross = findPath(g, g.idx(15, 0), g.idx(15, 10))!;
  for (let i = 0; i < 30 * 180; i++) {
    if (i % 6 === 0) for (const r of routes) sim.spawn(r);
    if (i % 90 === 0) sim.spawn(cross);
    sig.update(1 / 30);
    sim.step(1 / 30);
  }
  return { arrived, avgTime: total / arrived };
}

describe('avenue capacity', () => {
  it('moves clearly more traffic than a single-lane road', () => {
    const road = throughput(false);
    const ave = throughput(true);
    expect(ave.arrived).toBeGreaterThan(road.arrived * 1.3);
  });

  it('uses both lanes', () => {
    const g = new Grid(30, 3);
    for (let x = 0; x < 30; x++) g.set(x, 1, Tile.Road);
    const sim = new TrafficSim(g);
    for (let x = 0; x < 30; x++) sim.avenues.add(g.idx(x, 1));
    const path = findPath(g, g.idx(0, 1), g.idx(29, 1))!;
    const lanes = new Set<number>();
    for (let i = 0; i < 30 * 20; i++) {
      if (i % 4 === 0) sim.spawn(path);
      sim.step(1 / 30);
      for (const v of sim.vehicles) lanes.add(v.outLane);
    }
    expect(lanes.has(1)).toBe(true);
    expect(lanes.has(2)).toBe(true);
  });
});
