import { describe, expect, it } from 'vitest';
import { summarizeSave, timeAgo } from '../src/game/saveInfo';
import { SaveData } from '../src/game/save';

const base: SaveData = { v: 1, size: 64, money: 2500.4, seed: 1, rng: 1, roads: [], buildings: [], signals: [], stops: [], stage: 2, flow: 1, savedAt: 0 };

describe('save summaries', () => {
  it('says how long ago', () => {
    const now = 1_000_000_000_000;
    expect(timeAgo(now - 10_000, now)).toBe('just now');
    expect(timeAgo(now - 60_000, now)).toBe('1 minute ago');
    expect(timeAgo(now - 5 * 3600_000, now)).toBe('5 hours ago');
    expect(timeAgo(now - 2 * 86400_000, now)).toBe('2 days ago');
  });

  it('describes a campaign city and a sandbox', () => {
    const now = 1_000_000_000_000;
    const city = summarizeSave({ ...base, clock: 240 * 11 + 5, buildings: [['home', 0, 0, 1, 0]], savedAt: now - 120_000 }, now);
    expect(city.mode).not.toContain('Sandbox');
    expect(city.detail).toBe('Day 12 · 1 building · $2,500');
    expect(city.when).toBe('Saved 2 minutes ago');
    expect(summarizeSave({ ...base, sandbox: true }, now).mode).toBe('🧪 Sandbox');
  });
});
