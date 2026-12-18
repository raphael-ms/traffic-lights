import { Dir } from './grid';
import { SignalControl } from './junctions';

export type Axis = 0 | 1; // 0 = north/south travel, 1 = east/west travel
export type Light = 'green' | 'yellow' | 'red';

export const YELLOW_TIME = 2;
export const ALL_RED_TIME = 1;
export const MIN_GREEN = 3;
export const MAX_GREEN = 30;

/** Fixed-time two-phase traffic signal with yellow and all-red clearance. */
export class TrafficSignal implements SignalControl {
  /** Green duration per axis, seconds. */
  green: [number, number] = [8, 8];
  /** Phase offset in seconds, for coordinating neighbouring signals. */
  offset = 0;
  private t = 0;

  constructor(green?: [number, number], offset = 0) {
    if (green) this.green = [...green];
    this.offset = offset;
    this.t = offset;
  }

  get cycle(): number {
    return this.green[0] + this.green[1] + 2 * (YELLOW_TIME + ALL_RED_TIME);
  }

  update(dt: number): void {
    this.t = (this.t + dt) % this.cycle;
  }

  /** Which axis is currently being served and what its light shows. */
  state(): { axis: Axis; light: Light } {
    let t = this.t;
    for (const axis of [0, 1] as Axis[]) {
      if (t < this.green[axis]) return { axis, light: 'green' };
      t -= this.green[axis];
      if (t < YELLOW_TIME) return { axis, light: 'yellow' };
      t -= YELLOW_TIME;
      if (t < ALL_RED_TIME) return { axis, light: 'red' };
      t -= ALL_RED_TIME;
    }
    return { axis: 0, light: 'red' };
  }

  lightFor(axis: Axis): Light {
    const s = this.state();
    return s.axis === axis ? s.light : 'red';
  }

  allows(inDir: Dir): boolean {
    return this.lightFor((inDir % 2) as Axis) === 'green';
  }

  setGreen(axis: Axis, seconds: number): void {
    this.green[axis] = Math.max(MIN_GREEN, Math.min(MAX_GREEN, Math.round(seconds)));
    this.t %= this.cycle;
  }
}
