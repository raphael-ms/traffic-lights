import { describe, expect, it } from 'vitest';
import { formation } from '../src/render/birds';

describe('bird formation', () => {
  it('puts the leader in front and alternates the arms behind', () => {
    const f = formation(5, 1);
    expect(f[0]).toEqual({ x: 0, z: 0 });
    expect(f[1].x).toBeGreaterThan(0);
    expect(f[2].x).toBeLessThan(0);
    expect(Math.abs(f[1].x)).toBe(Math.abs(f[2].x));
    expect(f[3].z).toBeLessThan(f[1].z);
    expect(f.slice(1).every((p) => p.z < 0)).toBe(true);
  });
});
