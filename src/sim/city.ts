import { growStep } from './growth';
import { World } from './world';

/** Drives city growth over time. */
export class City {
  private timer = 0;
  /** Seconds between growth attempts. */
  interval = 4;
  maxLevel = 1;

  constructor(private world: World) {}

  update(dt: number): void {
    this.timer += dt;
    if (this.timer < this.interval) return;
    if (!Number.isFinite(this.interval)) return;
    this.timer = 0;
    const w = this.world;
    if (growStep(w.grid, w.buildings, w.rng, w.seed, this.maxLevel)) {
      w.events.emit('buildingsChanged', undefined);
    }
  }
}
