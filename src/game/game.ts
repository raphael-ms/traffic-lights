import { City } from '../sim/city';
import { TrafficSim } from '../sim/traffic';
import { TripManager } from '../sim/trips';
import { World } from '../sim/world';
import { Progression } from './progression';

const STEP = 1 / 30;

/** Owns all simulation systems and advances them at a fixed step. */
export class Game {
  readonly traffic: TrafficSim;
  readonly trips: TripManager;
  readonly city: City;
  readonly progression: Progression;
  /** Simulation speed multiplier; 0 = paused. */
  speed = 1;
  private acc = 0;
  private densityTimer = 0;

  constructor(readonly world: World) {
    this.traffic = new TrafficSim(world.grid, {
      onArrive: (v) => this.trips.onArrive(v),
      onGiveUp: () => this.trips.onGiveUp(),
    });
    this.trips = new TripManager(world, this.traffic);
    this.city = new City(world);
    this.progression = new Progression(world, this.city, this.trips.stats);
    world.events.on('roadsChanged', () => {
      this.traffic.validatePaths();
    });
    world.events.on('signalsChanged', () => this.syncSignals());
    this.syncSignals();
  }

  update(realDt: number): void {
    this.acc += realDt * this.speed;
    let steps = 0;
    while (this.acc >= STEP && steps < 40) {
      this.acc -= STEP;
      steps++;
      this.tick(STEP);
    }
    if (steps >= 40) this.acc = 0;
  }

  /** Attach world signals to junction controllers. */
  private syncSignals(): void {
    const j = this.traffic.junctions;
    for (const [tile, st] of j.entries()) if (st.signal && !this.world.signals.has(tile)) j.setSignal(tile, null);
    for (const [tile, sig] of this.world.signals) j.setSignal(tile, sig);
  }

  private tick(dt: number): void {
    for (const s of this.world.signals.values()) s.update(dt);
    this.progression.update(dt);
    this.city.update(dt);
    this.trips.update(dt);
    this.traffic.step(dt);
    this.densityTimer += dt;
    if (this.densityTimer >= 1) {
      this.densityTimer = 0;
      this.traffic.updateDensity();
    }
  }
}
