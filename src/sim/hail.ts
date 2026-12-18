import { Building } from './buildings';
import { Grid } from './grid';
import { findPath, roadComponents } from './pathfind';
import { TrafficSim } from './traffic';
import { Trip, TripManager } from './trips';
import { Vehicle } from './vehicle';
import { StopKind, World } from './world';

export const TAXIS_PER_STAND = 3;
/** How far (Manhattan) a taxi stand serves pickups from. */
export const TAXI_RADIUS = 6;
export const TAXI_SHARE = 0.3;
export const TAXI_COLOR = 0xffc300;
export const TAXI_UPKEEP = 0.8;
export const RIDESHARE_SHARE = 0.15;
/** Walking distance to a ride-hail zone. */
export const ZONE_RADIUS = 3;
/** Curbside dwell when stopping in the travel lane (s). */
export const CURB_DWELL = 2.5;
/** Dwell at a proper stand or zone (s). */
export const ZONE_DWELL = 0.8;
const SPAWN_TIMEOUT = 10;
const RIDE_COLORS = [0x3a3a3a, 0xf1faee, 0x8d99ae, 0x1d3557, 0x6d6875];

export interface HailPayload {
  kind: 'taxi' | 'rideshare';
  trip: Trip;
  pickK: number;
  dropK: number;
  picked: boolean;
  dropped: boolean;
  requestedAt: number;
  ideal: number;
  distance: number;
  /** Stand the taxi returns to, or -1. */
  home: number;
  pickTile: number;
  dropTile: number;
}

interface PendingRide {
  path: number[];
  payload: HailPayload;
  stops: { k: number; duration: number }[];
  since: number;
  color: number;
}

function manhattan(grid: Grid, a: number, x: number, z: number): number {
  return Math.abs(grid.xOf(a) - x) + Math.abs(grid.zOf(a) - z);
}

/** Taxi fleets based at stands, and app-based ride-hail cars. */
export class HailSystem {
  /** Idle taxis per stand tile. */
  readonly idle = new Map<number, number>();
  private pending: PendingRide[] = [];
  taxiEnabled = () => true;
  rideEnabled = () => true;
  stats = { taxiRides: 0, rideshareRides: 0 };
  private comp: Int32Array | null = null;

  constructor(
    private world: World,
    private traffic: TrafficSim,
    private trips: TripManager,
  ) {
    trips.modes.push((trip, from, to) => this.chooseTaxi(trip, from, to));
    trips.modes.push((trip, from, to) => this.chooseRide(trip, from, to));
    world.events.on('stopsChanged', () => this.syncStands());
    world.events.on('roadsChanged', () => (this.comp = null));
  }

  private stopsOf(kind: StopKind): number[] {
    const out: number[] = [];
    for (const [idx, k] of this.world.stops) if (k === kind) out.push(idx);
    return out;
  }

  /** Keep the idle map in step with the stands that exist. */
  private syncStands(): void {
    const stands = new Set(this.stopsOf('taxi'));
    for (const s of stands) if (!this.idle.has(s)) this.idle.set(s, TAXIS_PER_STAND);
    for (const s of [...this.idle.keys()]) if (!stands.has(s)) this.idle.delete(s);
  }

  get fleetSize(): number {
    return this.idle.size * TAXIS_PER_STAND;
  }

  private access(b: Building): number {
    const a = this.world.buildings.accessTile(b);
    return a ? this.world.grid.idx(a.x, a.z) : -1;
  }

  private nearest(stops: number[], x: number, z: number, radius: number, filter?: (s: number) => boolean): number {
    let best = -1;
    let bd = Infinity;
    for (const s of stops) {
      const d = manhattan(this.world.grid, s, x, z);
      if (d <= radius && d < bd && (!filter || filter(s))) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  /** Join path legs into one route, recording where each leg ends. */
  private chain(points: number[]): { route: number[]; ends: number[] } | null {
    const route = [points[0]];
    const ends = [0];
    for (let i = 1; i < points.length; i++) {
      if (points[i] === points[i - 1]) {
        ends.push(route.length - 1);
        continue;
      }
      const leg = findPath(this.world.grid, points[i - 1], points[i], this.traffic.density);
      if (!leg) return null;
      route.push(...leg.slice(1));
      ends.push(route.length - 1);
    }
    return { route, ends };
  }

  private payload(kind: 'taxi' | 'rideshare', trip: Trip, from: Building, to: Building, pickTile: number, dropTile: number, home: number): HailPayload {
    const distance = Math.abs(from.x - to.x) + Math.abs(from.z - to.z);
    return {
      kind,
      trip,
      pickK: 0,
      dropK: 0,
      picked: false,
      dropped: false,
      requestedAt: this.traffic.time,
      ideal: distance / 1.8 + 3,
      distance,
      home,
      pickTile,
      dropTile,
    };
  }

  private queue(path: number[], p: HailPayload, pickK: number, dropK: number, pickDwell: number, dropDwell: number, color: number): void {
    p.pickK = pickK;
    p.dropK = dropK;
    const stops: { k: number; duration: number }[] = [];
    if (pickK > 0 && pickK < path.length - 1) stops.push({ k: pickK, duration: pickDwell });
    if (dropK > pickK && dropK < path.length - 1) stops.push({ k: dropK, duration: dropDwell });
    if (pickK === 0) p.picked = true;
    this.pending.push({ path, payload: p, stops, since: this.traffic.time, color });
  }

  chooseTaxi(trip: Trip, from: Building, to: Building): boolean {
    if (!this.taxiEnabled() || this.idle.size === 0) return false;
    const stands = this.stopsOf('taxi');
    const stand = this.nearest(stands, from.x, from.z, TAXI_RADIUS, (s) => (this.idle.get(s) ?? 0) > 0);
    if (stand < 0 || !this.world.rng.chance(TAXI_SHARE)) return false;
    const a = this.access(from);
    const b = this.access(to);
    // Return to whichever stand is closest to the drop-off.
    const nearDrop = this.nearest(stands, to.x, to.z, Infinity);
    const home = nearDrop >= 0 ? nearDrop : stand;
    const c = this.chain([stand, a, b, home]);
    if (!c || c.route.length < 2) return false;
    this.idle.set(stand, (this.idle.get(stand) ?? 1) - 1);
    const p = this.payload('taxi', trip, from, to, a, b, home);
    this.queue(c.route, p, c.ends[1], c.ends[2], 1.5, 1.5, TAXI_COLOR);
    return true;
  }

  chooseRide(trip: Trip, from: Building, to: Building): boolean {
    if (!this.rideEnabled() || !this.world.rng.chance(RIDESHARE_SHARE)) return false;
    const g = this.world.grid;
    const zones = this.stopsOf('rideshare');
    const zoneA = this.nearest(zones, from.x, from.z, ZONE_RADIUS);
    const zoneB = this.nearest(zones, to.x, to.z, ZONE_RADIUS);
    const a = zoneA >= 0 ? zoneA : this.access(from);
    const b = zoneB >= 0 ? zoneB : this.access(to);
    if (a === b) return false;
    // The driver comes from somewhere nearby on the same network.
    if (!this.comp) this.comp = roadComponents(g);
    const comp = this.comp[a];
    let origin = -1;
    for (let tries = 0; tries < 20; tries++) {
      const x = g.xOf(a) + this.world.rng.int(17) - 8;
      const z = g.zOf(a) + this.world.rng.int(17) - 8;
      if (g.isRoad(x, z) && this.comp[g.idx(x, z)] === comp && g.idx(x, z) !== a) {
        origin = g.idx(x, z);
        break;
      }
    }
    if (origin < 0) return false;
    const c = this.chain([origin, a, b]);
    if (!c || c.route.length < 3) return false;
    const p = this.payload('rideshare', trip, from, to, a, b, -1);
    const color = RIDE_COLORS[this.world.rng.int(RIDE_COLORS.length)];
    this.queue(c.route, p, c.ends[1], c.ends[2], zoneA >= 0 ? ZONE_DWELL : CURB_DWELL, zoneB >= 0 ? ZONE_DWELL : CURB_DWELL, color);
    return true;
  }

  private finishTrip(p: HailPayload): void {
    if (p.dropped) return;
    p.dropped = true;
    const bonus = p.kind === 'taxi' ? 2 : 1.5;
    this.trips.complete(p.trip, p.ideal, this.traffic.time - p.requestedAt, p.distance, bonus);
    if (p.kind === 'taxi') this.stats.taxiRides++;
    else this.stats.rideshareRides++;
  }

  onStop(v: Vehicle): void {
    const p = v.trip as HailPayload;
    if (v.k === p.pickK) p.picked = true;
    if (v.k === p.dropK && p.picked) this.finishTrip(p);
  }

  onArrive(v: Vehicle): void {
    const p = v.trip as HailPayload;
    if (p.picked) this.finishTrip(p);
    if (p.kind === 'taxi') this.returnTaxi(p);
  }

  onGiveUp(v: Vehicle): void {
    const p = v.trip as HailPayload;
    if (!p.dropped) this.trips.recordFailure();
    if (p.kind === 'taxi') this.returnTaxi(p);
  }

  private returnTaxi(p: HailPayload): void {
    const home = this.idle.has(p.home) ? p.home : [...this.idle.keys()][0];
    if (home !== undefined) this.idle.set(home, Math.min(TAXIS_PER_STAND, (this.idle.get(home) ?? 0) + 1));
  }

  update(): void {
    const now = this.traffic.time;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const r = this.pending[i];
      const v = this.traffic.spawn(r.path, { kind: r.payload.kind, color: r.color, stops: r.stops, trip: r.payload });
      if (v) {
        this.pending.splice(i, 1);
      } else if (now - r.since > SPAWN_TIMEOUT) {
        this.pending.splice(i, 1);
        this.trips.recordFailure();
        if (r.payload.kind === 'taxi') this.returnTaxi(r.payload);
      }
    }
  }
}
