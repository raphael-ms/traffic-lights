import { describe, expect, it } from 'vitest';
import { E, Tile, W } from '../src/sim/grid';
import { WAVE_SPEED, greenWave } from '../src/sim/greenwave';
import { ALL_RED_TIME, TrafficSignal, YELLOW_TIME } from '../src/sim/signal';
import { World } from '../src/sim/world';

/** An east–west road at z=10 with side streets making junctions every 4 tiles. */
function corridor(): World {
  const world = new World(40, 40, 1e6);
  const z = 10;
  for (let x = 10; x <= 30; x++) world.grid.set(x, z, Tile.Road);
  for (const x of [12, 16, 20, 24, 28]) {
    world.grid.set(x, z - 1, Tile.Road);
    world.grid.set(x, z + 1, Tile.Road);
    world.signals.set(world.grid.idx(x, z), new TrafficSignal([8, 8]));
  }
  return world;
}

describe('TrafficSignal position', () => {
  it('round-trips through setPosition', () => {
    const s = new TrafficSignal([6, 9]);
    for (const t of [0, 3, 6.5, 8.2, 12, 20, s.cycle - 0.1]) {
      s.setPosition(t);
      expect(s.position).toBeCloseTo(t, 6);
    }
    s.setPosition(s.cycle + 2);
    expect(s.position).toBeCloseTo(2, 6);
    s.setPosition(-1);
    expect(s.position).toBeCloseTo(s.cycle - 1, 6);
  });

  it('reports when each axis turns green', () => {
    const s = new TrafficSignal([6, 9]);
    s.setPosition(s.greenStart(1));
    expect(s.state()).toEqual({ axis: 1, light: 'green' });
    expect(s.greenStart(1)).toBe(6 + YELLOW_TIME + ALL_RED_TIME);
  });

  it('starts at its offset', () => {
    expect(new TrafficSignal([8, 8], 13).position).toBeCloseTo(13, 6);
  });
});

describe('greenWave', () => {
  it('staggers downstream lights by travel time', () => {
    const world = corridor();
    const g = world.grid;
    const origin = world.signals.get(g.idx(12, 10))!;
    origin.setGreen(1, 14);
    origin.setPosition(origin.greenStart(1)); // east–west just turned green
    const r = greenWave(world, 12, 10, E);
    expect(r.coordinated).toBe(4);
    for (const x of [16, 20, 24, 28]) {
      const s = world.signals.get(g.idx(x, 10))!;
      expect(s.green).toEqual(origin.green);
      // After the travel time, this light's east–west green has just begun.
      s.update((x - 12) / WAVE_SPEED + 0.01);
      expect(s.state()).toEqual({ axis: 1, light: 'green' });
    }
  });

  it('leaves upstream lights alone and skips adaptive ones', () => {
    const world = corridor();
    const g = world.grid;
    const up = world.signals.get(g.idx(12, 10))!;
    up.setPosition(5);
    world.signals.get(g.idx(24, 10))!.mode = 'adaptive';
    const r = greenWave(world, 20, 10, E);
    expect(r).toEqual({ coordinated: 1, skippedAdaptive: 1 });
    expect(up.position).toBeCloseTo(5, 6);
    expect(greenWave(world, 12, 10, W).coordinated).toBe(0);
  });

  it('stops at a roundabout', () => {
    const world = corridor();
    world.roundabouts.add(world.grid.idx(20, 10));
    expect(greenWave(world, 12, 10, E).coordinated).toBe(1);
  });
});
