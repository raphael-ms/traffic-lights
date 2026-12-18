/** Sim seconds in one in-game day. */
export const DAY_LENGTH = 240;
export const START_HOUR = 6;

/** Trip demand multiplier through the day: [hour, multiplier], linearly interpolated. */
const DEMAND: [number, number][] = [
  [0, 0.25],
  [5, 0.25],
  [7, 1.4],
  [8, 1.9],
  [9.5, 1.0],
  [12, 0.9],
  [13, 1.1],
  [16, 1.1],
  [17.5, 1.9],
  [19, 1.0],
  [22, 0.45],
  [24, 0.25],
];

export function demandAt(hour: number): number {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < DEMAND.length; i++) {
    const [h1, d1] = DEMAND[i];
    if (h <= h1) {
      const [h0, d0] = DEMAND[i - 1];
      return d0 + ((d1 - d0) * (h - h0)) / (h1 - h0);
    }
  }
  return DEMAND[DEMAND.length - 1][1];
}

export type Period = 'night' | 'morning-rush' | 'day' | 'evening-rush' | 'evening';

export function periodAt(hour: number): Period {
  const h = ((hour % 24) + 24) % 24;
  if (h < 5.5 || h >= 22) return 'night';
  if (h >= 7 && h < 9.5) return 'morning-rush';
  if (h >= 16.5 && h < 19) return 'evening-rush';
  if (h >= 19) return 'evening';
  return 'day';
}

export const PERIOD_LABEL: Record<Period, string> = {
  night: '🌙 Night',
  'morning-rush': '🚗 Morning rush',
  day: '☀️ Day',
  'evening-rush': '🚗 Evening rush',
  evening: '🌆 Evening',
};

/** In-game time of day. */
export class DayClock {
  /** Sim seconds since the start of day 1 at START_HOUR. */
  elapsed = 0;

  update(dt: number): void {
    this.elapsed += dt;
  }

  get hour(): number {
    return (START_HOUR + (this.elapsed / DAY_LENGTH) * 24) % 24;
  }

  get day(): number {
    return 1 + Math.floor((START_HOUR + (this.elapsed / DAY_LENGTH) * 24) / 24);
  }

  get demand(): number {
    return demandAt(this.hour);
  }

  get period(): Period {
    return periodAt(this.hour);
  }

  label(): string {
    const h = this.hour;
    const hh = Math.floor(h);
    const mm = Math.floor((h - hh) * 60 / 15) * 15;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
}
