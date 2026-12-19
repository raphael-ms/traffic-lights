import { describe, expect, it } from 'vitest';
import { chordAt, midiToHz, moodFor } from '../src/ui/music';

describe('music', () => {
  it('cycles a four-bar progression per mood', () => {
    expect(chordAt(0, 'day')).toEqual(chordAt(4, 'day'));
    expect(chordAt(-1, 'day')).toEqual(chordAt(3, 'day'));
    expect(chordAt(1, 'night')).not.toEqual(chordAt(1, 'day'));
    for (const m of ['day', 'night', 'rain', 'event'] as const) expect(chordAt(2, m)).toHaveLength(4);
  });

  it('picks the mood from events, rain and the hour', () => {
    expect(moodFor(1, 1, true)).toBe('event');
    expect(moodFor(0, 0.8, false)).toBe('rain');
    expect(moodFor(0.9, 0.1, false)).toBe('night');
    expect(moodFor(0.1, 0.1, false)).toBe('day');
  });

  it('converts MIDI notes to frequencies', () => {
    expect(midiToHz(69)).toBeCloseTo(440);
    expect(midiToHz(57)).toBeCloseTo(220);
  });
});
