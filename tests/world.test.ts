import { describe, expect, it } from 'vitest';
import { COSTS, World } from '../src/sim/world';

describe('World roads', () => {
  it('charges for new road tiles and skips existing ones', () => {
    const w = new World(16, 16, 100);
    expect(w.buildRoads([{ x: 1, z: 1 }, { x: 2, z: 1 }])).toBe(2);
    expect(w.money).toBe(100 - 2 * COSTS.road);
    expect(w.buildRoads([{ x: 1, z: 1 }])).toBe(0);
    expect(w.money).toBe(100 - 2 * COSTS.road);
  });

  it('refuses when broke', () => {
    const w = new World(16, 16, 5);
    expect(w.buildRoads([{ x: 1, z: 1 }])).toBe(0);
    expect(w.grid.isRoad(1, 1)).toBe(false);
  });

  it('refuses outside the unlocked area', () => {
    const w = new World(32, 8, 1000);
    expect(w.buildRoads([{ x: 0, z: 0 }])).toBe(0);
  });

  it('refunds half on removal', () => {
    const w = new World(16, 16, 100);
    w.buildRoads([{ x: 1, z: 1 }]);
    w.removeRoads([{ x: 1, z: 1 }]);
    expect(w.money).toBe(100 - COSTS.road + COSTS.road / 2);
  });
});
