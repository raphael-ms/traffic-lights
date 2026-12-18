import { describe, expect, it } from 'vitest';
import { E, Grid, N, S, Tile, W } from '../src/sim/grid';
import { ringSegments } from '../src/sim/junctions';
import { RING_RADIUS, roundaboutCurve, sampleCurve } from '../src/sim/lanes';
import { findPath } from '../src/sim/pathfind';
import { TrafficSim } from '../src/sim/traffic';
import { Vehicle } from '../src/sim/vehicle';
import { World } from '../src/sim/world';

describe('ringSegments', () => {
  it('right turns use one segment, through two, left three', () => {
    const bits = (m: number) => m.toString(2).split('').filter((c) => c === '1').length;
    // Travelling north: right = east, straight = north, left = west.
    expect(bits(ringSegments(N, E))).toBe(1);
    expect(bits(ringSegments(N, N))).toBe(2);
    expect(bits(ringSegments(N, W))).toBe(3);
    expect(bits(ringSegments(N, S))).toBe(4);
  });

  it('right turns from all four approaches never conflict', () => {
    const rights = [ringSegments(N, E), ringSegments(E, S), ringSegments(S, W), ringSegments(W, N)];
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(rights[i] & rights[j]).toBe(0);
  });

  it('a through movement conflicts with crossing traffic from its left', () => {
    expect(ringSegments(N, N) & ringSegments(W, W)).not.toBe(0);
    expect(ringSegments(N, N) & ringSegments(S, S)).toBe(0);
  });
});

describe('roundabout curves', () => {
  it('stay away from the island', () => {
    const p = { x: 0, z: 0 };
    for (const [i, o] of [[N, N], [N, W], [E, E], [S, W]] as const) {
      const c = roundaboutCurve(i, o);
      for (let s = 0; s <= c.length; s += 0.02) {
        sampleCurve(c, s, p);
        expect(Math.hypot(p.x, p.z)).toBeGreaterThan(RING_RADIUS - 0.03);
      }
    }
  });

  it('are longer for left turns than right turns', () => {
    expect(roundaboutCurve(N, W).length).toBeGreaterThan(roundaboutCurve(N, E).length);
  });
});

describe('roundabout traffic', () => {
  it('moves crossing traffic through', () => {
    const g = new Grid(11, 11);
    for (let i = 0; i <= 10; i++) {
      g.set(i, 5, Tile.Road);
      g.set(5, i, Tile.Road);
    }
    const arrived: Vehicle[] = [];
    const sim = new TrafficSim(g, { onArrive: (v) => arrived.push(v) });
    sim.junctions.setRoundabout(g.idx(5, 5), true);
    const routes = [
      findPath(g, g.idx(0, 5), g.idx(10, 5))!,
      findPath(g, g.idx(5, 0), g.idx(5, 10))!,
      findPath(g, g.idx(10, 5), g.idx(5, 0))!,
      findPath(g, g.idx(5, 10), g.idx(0, 5))!,
    ];
    let spawned = 0;
    for (let i = 0; i < 30 * 120; i++) {
      if (i % 30 === 0 && i < 30 * 25) for (const r of routes) if (sim.spawn(r)) spawned++;
      sim.step(1 / 30);
    }
    expect(spawned).toBeGreaterThan(40);
    expect(arrived.length).toBe(spawned);
  });
});

describe('World roundabouts', () => {
  it('replace lights and vanish with their junction', () => {
    const w = new World(16, 16, 5000);
    for (let x = 4; x <= 10; x++) w.buildRoads([{ x, z: 8 }]);
    w.buildRoads([{ x: 7, z: 9 }]);
    w.placeSignal(7, 8);
    expect(w.placeRoundabout(7, 8)).toBe(true);
    expect(w.signals.size).toBe(0);
    expect(w.canPlaceSignal(7, 8)).toBe(false);
    w.removeRoads([{ x: 7, z: 9 }]);
    expect(w.roundabouts.size).toBe(0);
  });
});
