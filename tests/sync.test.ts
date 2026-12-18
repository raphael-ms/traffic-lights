import { describe, expect, it } from 'vitest';
import { SaveData } from '../src/game/save';
import { decideSync } from '../src/online/sync';

const save = (runId: string, savedAt: number, clock: number) => ({ runId, savedAt, clock }) as SaveData;

describe('cloud sync', () => {
  it('uploads when the cloud is empty', () => {
    expect(decideSync(save('a', 10, 5), null, null)).toBe('push');
  });

  it('uploads when this device wrote the cloud save, even for a new game', () => {
    expect(decideSync(save('new', 20, 0), save('old', 10, 900), { runId: 'old', savedAt: 10 })).toBe('push');
  });

  it('offers the cloud copy of the same run when it went further elsewhere', () => {
    expect(decideSync(save('a', 20, 100), save('a', 15, 800), null)).toBe('offer-cloud');
    expect(decideSync(save('a', 20, 800), save('a', 15, 100), null)).toBe('push');
  });

  it('asks when the cloud holds a city this device has never seen', () => {
    expect(decideSync(save('fresh', 20, 3), save('journey', 10, 5000), null)).toBe('choose');
  });
});
