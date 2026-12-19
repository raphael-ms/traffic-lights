import { describe, expect, it } from 'vitest';
import { initials, rankLabel } from '../src/online/standing';
import { bestPerPlayer, weekStart } from '../src/online/cloud';

describe('ranking helpers', () => {
  it('labels a rank with the field size when known', () => {
    expect(rankLabel(3, 41)).toBe('#3 of 41');
    expect(rankLabel(3, null)).toBe('#3');
    // A stale player count must not produce "#5 of 4".
    expect(rankLabel(5, 4)).toBe('#5');
  });

  it('makes initials from a display name', () => {
    expect(initials('Ada Lovelace')).toBe('AL');
    expect(initials('  grace  ')).toBe('G');
    expect(initials('Jean Luc Picard')).toBe('JP');
    expect(initials('')).toBe('?');
  });

  it('starts the week on Monday, midnight UTC', () => {
    // Saturday 19 Dec 2026 → Monday 14 Dec.
    expect(weekStart(new Date('2026-12-19T15:00:00Z')).toISOString()).toBe('2026-12-14T00:00:00.000Z');
    // A Monday is its own week start; a Sunday belongs to the week before.
    expect(weekStart(new Date('2026-12-14T00:30:00Z')).toISOString()).toBe('2026-12-14T00:00:00.000Z');
    expect(weekStart(new Date('2026-12-20T23:59:00Z')).toISOString()).toBe('2026-12-14T00:00:00.000Z');
  });

  it("keeps each player's best run in ranking order", () => {
    const rows = [
      { user_id: 'a', player_name: 'A', stage: 2, sim_seconds: 900, population: 500 },
      { user_id: 'b', player_name: 'B', stage: 3, sim_seconds: 2000, population: 900 },
      { user_id: 'a', player_name: 'A', stage: 3, sim_seconds: 1500, population: 800 },
      { user_id: 'c', player_name: 'C', stage: 2, sim_seconds: 800, population: 400 },
    ];
    const best = bestPerPlayer(rows);
    expect(best.map((r) => r.user_id)).toEqual(['a', 'b', 'c']);
    expect(best[0].sim_seconds).toBe(1500);
  });
});
