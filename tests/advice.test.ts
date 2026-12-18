import { describe, expect, it } from 'vitest';
import { adviseJam } from '../src/game/advice';
import { Unlock } from '../src/game/progression';
import { World } from '../src/sim/world';

function cross(): World {
  const w = new World(20, 20, 100000);
  const t: { x: number; z: number }[] = [];
  for (let i = 4; i <= 14; i++) t.push({ x: i, z: 9 }, { x: 9, z: i });
  w.buildRoads(t);
  return w;
}

describe('adviseJam', () => {
  it('suggests controls for a plain junction, depending on unlocks', () => {
    const w = cross();
    const j = w.grid.idx(9, 9);
    expect(adviseJam(w, j, new Set()).tip).toBe('add traffic lights');
    expect(adviseJam(w, j, new Set<Unlock>(['roundabout'])).tip).toContain('roundabout');
  });

  it('suggests retiming or widening at signals', () => {
    const w = cross();
    const j = w.grid.idx(9, 9);
    w.placeSignal(9, 9);
    expect(adviseJam(w, j, new Set()).tip).toContain('more green');
    expect(adviseJam(w, j, new Set<Unlock>(['adaptive'])).tip).toContain('adaptive');
    w.signals.get(j)!.mode = 'adaptive';
    expect(adviseJam(w, j, new Set<Unlock>(['adaptive', 'avenue'])).tip).toContain('avenue');
    expect(adviseJam(w, j, new Set<Unlock>(['adaptive'])).tip).toContain('parallel road');
  });

  it('names roundabouts, stops and plain roads', () => {
    const w = cross();
    w.placeRoundabout(9, 9);
    expect(adviseJam(w, w.grid.idx(9, 9), new Set()).place).toBe('a roundabout');
    w.placeStop(6, 9, 'bus');
    expect(adviseJam(w, w.grid.idx(6, 9), new Set()).place).toBe('a stop');
    expect(adviseJam(w, w.grid.idx(12, 9), new Set()).place).toBe('a road');
  });
});
