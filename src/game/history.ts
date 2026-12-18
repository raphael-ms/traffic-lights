import { Game } from './game';

export interface Sample {
  t: number;
  flow: number;
  population: number;
  vehicles: number;
  money: number;
}

export interface ModeSplit {
  car: number;
  bus: number;
  taxi: number;
  rideshare: number;
  walk: number;
}

/** Sim seconds between samples. */
export const SAMPLE_EVERY = 5;
/** Samples kept (5s each → 20 minutes). */
export const MAX_SAMPLES = 240;

/** Rolling time series of city stats and trip-mode totals. */
export class History {
  readonly samples: Sample[] = [];
  private acc = 0;

  constructor(private game: Game) {}

  update(dt: number): void {
    this.acc += dt;
    if (this.acc < SAMPLE_EVERY) return;
    this.acc -= SAMPLE_EVERY;
    const g = this.game;
    this.samples.push({
      t: g.traffic.time,
      flow: g.trips.stats.flow,
      population: g.world.buildings.totals().residents,
      vehicles: g.traffic.vehicles.length,
      money: g.world.money,
    });
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();
  }

  /** Completed trips by mode since the game started (this session). */
  modes(): ModeSplit {
    const g = this.game;
    const bus = g.transit.stats.riders;
    const taxi = g.hail.stats.taxiRides;
    const rideshare = g.hail.stats.rideshareRides;
    const walk = g.trips.stats.walked;
    const car = Math.max(0, g.trips.stats.completed - bus - taxi - rideshare - walk);
    return { car, bus, taxi, rideshare, walk };
  }
}
