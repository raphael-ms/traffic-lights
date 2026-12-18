import { describe, expect, it } from 'vitest';
import { lPath, rectTiles } from '../src/game/paths';

describe('lPath', () => {
  it('returns a single tile for identical endpoints', () => {
    expect(lPath({ x: 2, z: 2 }, { x: 2, z: 2 })).toEqual([{ x: 2, z: 2 }]);
  });

  it('walks the longer axis first', () => {
    const p = lPath({ x: 0, z: 0 }, { x: 3, z: 1 });
    expect(p).toEqual([
      { x: 0, z: 0 },
      { x: 1, z: 0 },
      { x: 2, z: 0 },
      { x: 3, z: 0 },
      { x: 3, z: 1 },
    ]);
  });

  it('handles negative directions', () => {
    const p = lPath({ x: 2, z: 5 }, { x: 1, z: 2 });
    expect(p[0]).toEqual({ x: 2, z: 5 });
    expect(p[p.length - 1]).toEqual({ x: 1, z: 2 });
    expect(p.length).toBe(5);
  });
});

describe('rectTiles', () => {
  it('covers the rectangle', () => {
    expect(rectTiles({ x: 1, z: 1 }, { x: 0, z: 0 }).length).toBe(4);
  });
});
