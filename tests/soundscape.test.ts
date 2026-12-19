import { describe, expect, it } from 'vitest';
import { HONK_RANGE, falloff, honkRate } from '../src/ui/soundscape';

describe('Soundscape', () => {
  it('honks more in bigger jams, up to a cap', () => {
    expect(honkRate(3)).toBeLessThan(honkRate(10));
    expect(honkRate(1000)).toBeLessThanOrEqual(0.5);
    expect(honkRate(0)).toBeGreaterThan(0);
  });

  it('fades honks with distance from the camera focus', () => {
    expect(falloff(0)).toBe(1);
    expect(falloff(HONK_RANGE / 2)).toBeLessThan(falloff(2));
    expect(falloff(HONK_RANGE)).toBe(0);
    expect(falloff(HONK_RANGE * 2)).toBe(0);
  });
});
