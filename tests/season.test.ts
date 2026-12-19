import { describe, expect, it } from 'vitest';
import { isWinter, nextSnowCover } from '../src/game/season';

describe('season', () => {
  it('is winter from December to February', () => {
    expect(isWinter(new Date('2026-12-19'), '')).toBe(true);
    expect(isWinter(new Date('2027-02-10'), '')).toBe(true);
    expect(isWinter(new Date('2027-03-01'), '')).toBe(false);
    expect(isWinter(new Date('2026-07-01'), '')).toBe(false);
  });

  it('can be forced with a query parameter', () => {
    expect(isWinter(new Date('2026-07-01'), '?season=winter')).toBe(true);
    expect(isWinter(new Date('2026-12-19'), '?season=summer')).toBe(false);
  });

  it('builds snow cover while snowing and melts it slowly', () => {
    let c = 0;
    for (let i = 0; i < 10; i++) c = nextSnowCover(c, 1, 1);
    expect(c).toBeCloseTo(0.35);
    const melted = nextSnowCover(c, 0, 10);
    expect(melted).toBeLessThan(c);
    expect(melted).toBeGreaterThan(c - 0.1);
    expect(nextSnowCover(1, 1, 100)).toBe(1);
    expect(nextSnowCover(0, 0, 100)).toBe(0);
  });
});
