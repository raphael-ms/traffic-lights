import { describe, expect, it } from 'vitest';
import { DailyMissions, dateKey, MissionCounters, MISSIONS_PER_DAY, pickMissions } from '../src/game/missions';

function memoryStore() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

const zero: MissionCounters = { trips: 0, ambulance: 0, signals: 0, riders: 0, taxi: 0, income: 0, walk: 0, flowOk: false };

describe('daily missions', () => {
  it('picks the same three missions for everyone on a given day', () => {
    const a = pickMissions('2026-12-19', 1, () => true);
    const b = pickMissions('2026-12-19', 1, () => true);
    expect(a).toEqual(b);
    expect(a).toHaveLength(MISSIONS_PER_DAY);
    expect(new Set(a.map((m) => m.kind)).size).toBe(MISSIONS_PER_DAY);
  });

  it('only offers missions the city can do', () => {
    for (const date of ['2026-01-01', '2026-05-05', '2026-12-24', '2027-03-14']) {
      const kinds = pickMissions(date, 0, () => false).map((m) => m.kind);
      expect(kinds).not.toContain('ambulance');
      expect(kinds).not.toContain('riders');
      expect(kinds).not.toContain('taxi');
    }
  });

  it('counts only rises in a counter, and completes once', () => {
    const store = memoryStore();
    const dm = new DailyMissions(() => 0, () => false, store, () => '2026-12-19');
    // Force a known mission set.
    dm.day.missions = [{ kind: 'trips', target: 10, progress: 0, reward: 100, done: false }];
    let completed = 0;
    dm.onComplete = () => completed++;
    dm.update({ ...zero, trips: 500 }, 1); // first reading only sets the baseline
    expect(dm.day.missions[0].progress).toBe(0);
    dm.update({ ...zero, trips: 506 }, 1);
    expect(dm.day.missions[0].progress).toBe(6);
    dm.update({ ...zero, trips: 2 }, 1); // a reload reset the counter: no loss, no gain
    dm.update({ ...zero, trips: 8 }, 1);
    expect(dm.day.missions[0].progress).toBe(10);
    expect(dm.day.missions[0].done).toBe(true);
    dm.update({ ...zero, trips: 50 }, 1);
    expect(completed).toBe(1);
  });

  it('times the flow mission and keeps progress across reloads on the same day', () => {
    const store = memoryStore();
    const dm = new DailyMissions(() => 0, () => false, store, () => '2026-12-19');
    dm.day.missions = [{ kind: 'flow', target: 60, progress: 0, reward: 100, done: false }];
    dm.update({ ...zero, flowOk: true }, 20);
    dm.update({ ...zero, flowOk: false }, 20);
    expect(dm.day.missions[0].progress).toBe(20);
    const again = new DailyMissions(() => 0, () => false, store, () => '2026-12-19');
    expect(again.day.missions[0].progress).toBe(20);
    const tomorrow = new DailyMissions(() => 0, () => false, store, () => '2026-12-20');
    expect(tomorrow.day.date).toBe('2026-12-20');
    expect(tomorrow.day.missions.every((m) => m.progress === 0)).toBe(true);
  });

  it('formats local dates', () => {
    expect(dateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
