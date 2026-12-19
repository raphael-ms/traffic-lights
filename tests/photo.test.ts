import { describe, expect, it } from 'vitest';
import { photoName } from '../src/ui/photoMode';

describe('photoName', () => {
  it('names pictures after the in-game day and time', () => {
    expect(photoName(5, '21:30')).toBe('traffic-lights-day-5-2130.png');
    expect(photoName(12, '07:05')).toBe('traffic-lights-day-12-0705.png');
  });
});
