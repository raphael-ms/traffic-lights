import { Dir } from './grid';
import { SignalControl } from './junctions';

export type Axis = 0 | 1; // 0 = north/south travel, 1 = east/west travel
export type Light = 'green' | 'yellow' | 'red';
export type SignalMode = 'fixed' | 'adaptive';

export const YELLOW_TIME = 2;
export const ALL_RED_TIME = 1;
export const MIN_GREEN = 3;
export const MAX_GREEN = 30;

/** Phases in order: green, yellow, all-red for axis 0, then the same for axis 1. */
const PHASES: { axis: Axis; light: Light }[] = [
  { axis: 0, light: 'green' },
  { axis: 0, light: 'yellow' },
  { axis: 0, light: 'red' },
  { axis: 1, light: 'green' },
  { axis: 1, light: 'yellow' },
  { axis: 1, light: 'red' },
];

/**
 * Two-phase traffic signal with yellow and all-red clearance.
 * Fixed mode runs each green for its set time. Adaptive mode treats the set
 * time as a maximum and ends a green early once its axis is empty while the
 * other axis has vehicles waiting.
 */
export class TrafficSignal implements SignalControl {
  /** Green duration per axis, seconds (the maximum in adaptive mode). */
  green: [number, number] = [8, 8];
  /** Where in its cycle the signal started, seconds (saves store the current position here). */
  offset = 0;
  mode: SignalMode = 'fixed';
  /** Vehicles approaching per axis, set by the simulation each tick. */
  demand: [number, number] = [0, 0];
  private phase = 0;
  private elapsed = 0;

  constructor(green?: [number, number], offset = 0, mode: SignalMode = 'fixed') {
    if (green) this.green = [...green];
    this.offset = offset;
    this.mode = mode;
    if (offset > 0) this.setPosition(offset);
  }

  get cycle(): number {
    return this.green[0] + this.green[1] + 2 * (YELLOW_TIME + ALL_RED_TIME);
  }

  private duration(p: number): number {
    const { axis, light } = PHASES[p];
    if (light === 'green') return this.green[axis];
    return light === 'yellow' ? YELLOW_TIME : ALL_RED_TIME;
  }

  update(dt: number): void {
    this.elapsed += dt;
    for (let guard = 0; guard < 8; guard++) {
      const { axis, light } = PHASES[this.phase];
      let end = this.duration(this.phase);
      if (this.mode === 'adaptive' && light === 'green') {
        const other = (1 - axis) as Axis;
        if (this.demand[other] === 0) end = Infinity; // nobody waiting: hold green
        else if (this.demand[axis] === 0) end = Math.min(end, MIN_GREEN); // gap-out
      }
      if (this.elapsed < end) return;
      this.elapsed -= Number.isFinite(end) ? end : 0;
      this.phase = (this.phase + 1) % PHASES.length;
    }
  }

  /** Which axis is currently being served and what its light shows. */
  state(): { axis: Axis; light: Light } {
    return PHASES[this.phase];
  }

  lightFor(axis: Axis): Light {
    const s = this.state();
    return s.axis === axis ? s.light : 'red';
  }

  allows(inDir: Dir): boolean {
    return this.lightFor((inDir % 2) as Axis) === 'green';
  }

  /** Seconds since the current cycle started (axis 0 green begins at 0). */
  get position(): number {
    let t = this.elapsed;
    for (let p = 0; p < this.phase; p++) t += this.duration(p);
    return t;
  }

  /** Jump to a point in the cycle, wrapping values outside [0, cycle). */
  setPosition(t: number): void {
    const c = this.cycle;
    this.phase = 0;
    this.elapsed = 0;
    let rest = ((t % c) + c) % c;
    while (rest >= this.duration(this.phase)) {
      rest -= this.duration(this.phase);
      this.phase = (this.phase + 1) % PHASES.length;
    }
    this.elapsed = rest;
  }

  /** Cycle time at which the given axis turns green. */
  greenStart(axis: Axis): number {
    return axis === 0 ? 0 : this.green[0] + YELLOW_TIME + ALL_RED_TIME;
  }

  setGreen(axis: Axis, seconds: number): void {
    this.green[axis] = Math.max(MIN_GREEN, Math.min(MAX_GREEN, Math.round(seconds)));
  }
}
