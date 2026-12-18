import { describe, expect, it } from 'vitest';
import { DAY_LENGTH, DayClock, START_HOUR, demandAt, periodAt } from '../src/sim/clock';

describe('DayClock', () => {
  it('starts in the morning on day 1', () => {
    const c = new DayClock();
    expect(c.hour).toBe(START_HOUR);
    expect(c.day).toBe(1);
    expect(c.label()).toBe('06:00');
  });

  it('wraps into the next day', () => {
    const c = new DayClock();
    c.update(DAY_LENGTH);
    expect(c.hour).toBeCloseTo(START_HOUR);
    expect(c.day).toBe(2);
  });

  it('peaks demand at rush hours and drops at night', () => {
    expect(demandAt(8)).toBeGreaterThan(demandAt(12));
    expect(demandAt(17.5)).toBeGreaterThan(demandAt(12));
    expect(demandAt(3)).toBeLessThan(demandAt(12) / 2);
    expect(periodAt(8)).toBe('morning-rush');
    expect(periodAt(18)).toBe('evening-rush');
    expect(periodAt(23)).toBe('night');
  });
});
