import { Rng } from './rng';

export type Sky = 'clear' | 'rain';

/** Seconds of clear weather between showers: a random value in this range. */
export const CLEAR_SPELL: [number, number] = [150, 320];
/** Seconds a shower lasts: a random value in this range. */
export const RAIN_SPELL: [number, number] = [60, 120];
/** Seconds to fade rain in or out. */
export const RAIN_FADE = 8;
/** How much heavy rain slows traffic (0.25 = 25% lower top speed). */
export const RAIN_SLOWDOWN = 0.25;

/**
 * Passing showers. Rain fades in and out, and while it falls drivers slow
 * down, so networks running near capacity feel it first.
 */
export class Weather {
  sky: Sky = 'clear';
  /** 0 = dry, 1 = full rain; follows `sky` gradually. */
  intensity = 0;
  /** Showers fall as snow (winter). Only changes how they look and sound. */
  snow = false;
  enabled: () => boolean = () => true;
  private timer: number;
  private rng: Rng;

  constructor(seed = 1) {
    // Its own generator, so weather never shifts the city's random choices.
    this.rng = new Rng(seed ^ 0x5eed);
    this.timer = this.spell(CLEAR_SPELL);
  }

  private spell([lo, hi]: [number, number]): number {
    return lo + this.rng.next() * (hi - lo);
  }

  /** Multiplier on vehicle top speed. */
  get speedFactor(): number {
    return 1 - RAIN_SLOWDOWN * this.intensity;
  }

  update(dt: number): void {
    this.timer -= dt;
    if (this.timer <= 0) {
      if (this.sky === 'rain') {
        this.sky = 'clear';
        this.timer = this.spell(CLEAR_SPELL);
      } else if (this.enabled()) {
        this.sky = 'rain';
        this.timer = this.spell(RAIN_SPELL);
      } else {
        this.timer = this.spell(CLEAR_SPELL);
      }
    }
    const target = this.sky === 'rain' ? 1 : 0;
    const step = dt / RAIN_FADE;
    this.intensity = target > this.intensity ? Math.min(target, this.intensity + step) : Math.max(target, this.intensity - step);
  }

  /** Start or stop rain right away (fades as usual). */
  set(sky: Sky, duration?: number): void {
    this.sky = sky;
    this.timer = duration ?? this.spell(sky === 'rain' ? RAIN_SPELL : CLEAR_SPELL);
  }
}
