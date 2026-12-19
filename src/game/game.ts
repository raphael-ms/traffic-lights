import { City } from '../sim/city';
import { TrafficSim } from '../sim/traffic';
import { TripManager } from '../sim/trips';
import { World } from '../sim/world';
import { Progression } from './progression';
import { BUS_UPKEEP, TransitSystem } from '../sim/transit';
import { HailSystem, TAXI_UPKEEP } from '../sim/hail';
import { detectJams, Jam } from '../sim/jams';
import { DayClock } from '../sim/clock';
import { History } from './history';
import { Happenings } from '../sim/happenings';
import { Achievements } from './achievements';
import { Weather } from '../sim/weather';
import { RunTracker } from './run';
import { Emergencies } from '../sim/emergencies';

const STEP = 1 / 30;

/** Owns all simulation systems and advances them at a fixed step. */
export class Game {
  readonly traffic: TrafficSim;
  readonly trips: TripManager;
  readonly city: City;
  readonly progression: Progression;
  readonly transit: TransitSystem;
  readonly hail: HailSystem;
  readonly happenings: Happenings;
  readonly achievements: Achievements;
  readonly weather: Weather;
  readonly emergencies: Emergencies;
  readonly clock = new DayClock();
  readonly history: History = new History(this);
  /** Campaign run identity and stage timeline for the leaderboard. */
  readonly run = new RunTracker();
  /** Simulation speed multiplier; 0 = paused. */
  speed = 1;
  private acc = 0;
  private densityTimer = 0;
  private demandTimer = 0;
  /** Current jam hotspots, refreshed once per sim second. */
  jams: Jam[] = [];
  /** One-off player actions the tutorial listens for. */
  readonly tutorialFlags = new Set<string>();

  constructor(readonly world: World) {
    this.traffic = new TrafficSim(world.grid, {
      onArrive: (v, now) => {
        if (v.kind === 'ambulance') this.emergencies.onArrive(v, now);
        else if (v.kind === 'bus') this.transit.onBusEnd(v, true);
        else if (v.kind === 'taxi' || v.kind === 'rideshare') this.hail.onArrive(v);
        else this.trips.onArrive(v);
      },
      onGiveUp: (v, now) => {
        if (v.kind === 'ambulance') this.emergencies.onGiveUp(v, now);
        else if (v.kind === 'bus') this.transit.onBusEnd(v, false);
        else if (v.kind === 'taxi' || v.kind === 'rideshare') this.hail.onGiveUp(v);
        else this.trips.onGiveUp();
      },
      onStop: (v) => {
        if (v.kind === 'bus') this.transit.onStop(v);
        else if (v.kind === 'taxi' || v.kind === 'rideshare') this.hail.onStop(v);
      },
    });
    this.traffic.avenues = world.avenues;
    this.trips = new TripManager(world, this.traffic);
    this.city = new City(world);
    this.progression = new Progression(world, this.city, this.trips.stats);
    this.transit = new TransitSystem(world, this.traffic, this.trips);
    this.transit.enabled = () => this.progression.unlocked.has('bus');
    this.hail = new HailSystem(world, this.traffic, this.trips);
    this.hail.taxiEnabled = () => this.progression.unlocked.has('taxi');
    this.hail.rideEnabled = () => this.progression.unlocked.has('rideshare');
    this.happenings = new Happenings(world, this.trips);
    this.happenings.enabled = () => this.progression.stageIndex >= 1;
    this.achievements = new Achievements(this);
    this.emergencies = new Emergencies(world, this.traffic);
    this.emergencies.enabled = () => this.progression.stageIndex >= 1;
    this.weather = new Weather(world.seed);
    this.weather.enabled = () => this.progression.stageIndex >= 1;
    this.progression.events.on('stageAdvanced', () => {
      if (!this.progression.sandbox) this.run.reach(this.progression.stageIndex, this.clock.elapsed);
    });
    this.progression.extraUpkeep = () => this.transit.busCount * BUS_UPKEEP + this.hail.fleetSize * TAXI_UPKEEP;
    world.events.on('roadsChanged', () => {
      this.traffic.validatePaths();
    });
    world.events.on('signalsChanged', () => this.syncSignals());
    world.events.on('roundaboutsChanged', () => this.syncSignals());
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
    for (const [tile, st] of j.entries()) if (st.roundabout && !this.world.roundabouts.has(tile)) j.setRoundabout(tile, false);
    for (const tile of this.world.roundabouts) j.setRoundabout(tile, true);
  }

  /** Count vehicles approaching each signal, per axis, for adaptive control. */
  private measureDemand(): void {
    const signals = this.world.signals;
    if (signals.size === 0) return;
    for (const s of signals.values()) s.demand = [0, 0];
    const g = this.world.grid;
    for (const v of this.traffic.vehicles) {
      for (let a = 1; a <= 2; a++) {
        const k = v.k + a;
        if (k >= v.path.length) break;
        const sig = signals.get(v.path[k]);
        if (!sig) continue;
        const prev = v.path[k - 1];
        // Travel direction into the junction decides the axis: same x means north/south.
        const axis = g.xOf(prev) === g.xOf(v.path[k]) ? 0 : 1;
        sig.demand[axis]++;
        break;
      }
    }
  }

  private tick(dt: number): void {
    this.clock.update(dt);
    const sky = this.weather.sky;
    this.weather.update(dt);
    if (sky !== this.weather.sky) {
      this.world.events.emit('message', {
        text: this.weather.snow
          ? this.weather.sky === 'rain'
            ? '❄️ Snow is falling. Drivers slow down on slippery roads.'
            : '🌤️ The snow has stopped.'
          : this.weather.sky === 'rain'
            ? '🌧️ Rain is coming in. Drivers slow down on wet roads.'
            : '🌤️ The rain has cleared.',
        kind: 'info',
      });
    }
    this.traffic.speedFactor = this.weather.speedFactor;
    this.history.update(dt);
    this.trips.timeScale = this.clock.demand;
    this.demandTimer += dt;
    if (this.demandTimer >= 0.25) {
      this.demandTimer = 0;
      this.measureDemand();
    }
    for (const s of this.world.signals.values()) s.update(dt);
    this.progression.update(dt);
    this.city.update(dt);
    this.happenings.update(dt, this.traffic.time);
    this.emergencies.update(this.traffic.time);
    this.trips.update(dt);
    this.transit.update(dt);
    this.hail.update();
    this.traffic.step(dt);
    this.achievements.update(dt);
    this.densityTimer += dt;
    if (this.densityTimer >= 1) {
      this.densityTimer = 0;
      this.traffic.updateDensity();
      this.jams = detectJams(this.traffic.vehicles);
      this.emergencies.sweep(this.traffic.time);
    }
  }
}
