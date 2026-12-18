import { Building, BuildingKind, capacityOf } from './buildings';
import { findPath, roadComponents } from './pathfind';
import { TrafficSim } from './traffic';
import { Vehicle } from './vehicle';
import { World } from './world';

export type TripPurpose = 'commute' | 'shop' | 'return';

export interface Trip {
  from: number;
  to: number;
  purpose: TripPurpose;
  /** Venue id when the trip is part of a crowd event. */
  event?: number;
}

interface Pending {
  trip: Trip;
  path: number[];
  queuedAt: number;
}

interface Scheduled {
  at: number;
  trip: Trip;
}

export const CAR_COLORS = [0xe63946, 0x1d3557, 0xf1faee, 0x457b9d, 0xffb703, 0x2a9d8f, 0x6d6875, 0x264653, 0xe76f51, 0x8ecae6];

/** Trips generated per resident per second. */
export const TRIP_RATE = 1 / 150;
/** Trips this short (Manhattan tiles) are walked: no vehicle needed. */
export const WALK_DIST = 5;
/** Car trips per resident by home density level (denser living, fewer car trips). */
export const DENSITY_TRIP_FACTOR = [0, 1, 0.75, 0.55];
/** Distance (tiles) at which a destination's attractiveness halves. */
export const DISTANCE_DECAY = 12;
/** Lowest share of car trips residents still make when traffic is at its worst. */
export const MIN_DEMAND = 0.45;
/** Flow at or above which nobody skips a trip; demand falls linearly below it. */
export const SUPPRESS_BELOW = 0.75;
/** Give up on a queued spawn after this many seconds without room. */
const SPAWN_TIMEOUT = 20;

export interface TripStats {
  completed: number;
  gaveUp: number;
  /** Exponential moving average of ideal/actual trip time, 0..1. */
  flow: number;
  income: number;
  walked: number;
}

/** Generates trips between buildings and turns them into vehicles. */
export class TripManager {
  readonly stats: TripStats = { completed: 0, gaveUp: 0, flow: 1, income: 0, walked: 0 };
  private pending: Pending[] = [];
  private scheduled: Scheduled[] = [];
  private comp: Int32Array | null = null;
  private destByComp = new Map<number, { kinds: Record<BuildingKind, Building[]> }>();
  private acc = 0;
  /** Multiplies trip generation (time-of-day, difficulty). */
  rateScale = 1;
  /** Time-of-day demand multiplier, set by the game clock. */
  timeScale = 1;
  /**
   * Alternative modes (transit, taxis). Each may claim a trip; return true
   * to take it, in which case no private car is spawned.
   */
  readonly modes: Array<(trip: Trip, from: Building, to: Building) => boolean> = [];
  /** Called when a crowd-event trip arrives at its venue. */
  onEventArrival: ((trip: Trip) => void) | null = null;

  constructor(
    private world: World,
    private traffic: TrafficSim,
  ) {
    world.events.on('roadsChanged', () => this.invalidate());
    world.events.on('buildingsChanged', () => this.invalidate());
  }

  invalidate(): void {
    this.comp = null;
  }

  private ensureIndex(): Int32Array {
    if (this.comp) return this.comp;
    const g = this.world.grid;
    this.comp = roadComponents(g);
    this.destByComp.clear();
    for (const b of this.world.buildings.list) {
      const a = this.world.buildings.accessTile(b);
      if (!a) continue;
      const c = this.comp[g.idx(a.x, a.z)];
      let e = this.destByComp.get(c);
      if (!e) {
        e = { kinds: { home: [], work: [], shop: [] } };
        this.destByComp.set(c, e);
      }
      e.kinds[b.kind].push(b);
    }
    return this.comp;
  }

  /** Whether two buildings share a road network. */
  connected(a: Building, b: Building): boolean {
    const comp = this.ensureIndex();
    const ia = this.accessIdx(a);
    const ib = this.accessIdx(b);
    return ia >= 0 && ib >= 0 && comp[ia] === comp[ib];
  }

  private accessIdx(b: Building): number {
    const a = this.world.buildings.accessTile(b);
    return a ? this.world.grid.idx(a.x, a.z) : -1;
  }

  /** Pick a destination weighted by size, preferring nearby ones. */
  private pickWeighted(list: Building[], from: Building): Building | null {
    if (list.length === 0) return null;
    const weight = (b: Building) => capacityOf(b) / (1 + (Math.abs(b.x - from.x) + Math.abs(b.z - from.z)) / DISTANCE_DECAY);
    let total = 0;
    for (const b of list) total += weight(b);
    let r = this.world.rng.next() * total;
    for (const b of list) {
      r -= weight(b);
      if (r <= 0) return b;
    }
    return list[list.length - 1];
  }

  /** Plan and queue a trip; returns false if no route exists. */
  request(trip: Trip): boolean {
    const store = this.world.buildings;
    const from = store.list.find((b) => b.id === trip.from);
    const to = store.list.find((b) => b.id === trip.to);
    if (!from || !to) return false;
    const a = this.accessIdx(from);
    const b = this.accessIdx(to);
    if (a < 0 || b < 0 || a === b) return false;
    if (Math.abs(from.x - to.x) + Math.abs(from.z - to.z) <= WALK_DIST) {
      this.stats.walked++;
      this.complete(trip, 1, 1, 0, 0);
      return true;
    }
    for (const mode of this.modes) if (mode(trip, from, to)) return true;
    const path = findPath(this.world.grid, a, b, this.traffic.density);
    if (!path || path.length < 2) return false;
    this.pending.push({ trip, path, queuedAt: this.traffic.time });
    return true;
  }

  /**
   * Share of car trips residents still make given current traffic flow. When
   * the roads are badly jammed, people stay home, combine errands or travel
   * later, which gives a congested network room to recover.
   */
  get demandFactor(): number {
    const f = Math.max(0, Math.min(1, this.stats.flow / SUPPRESS_BELOW));
    return MIN_DEMAND + (1 - MIN_DEMAND) * f;
  }

  private generate(dt: number): void {
    const suppress = this.demandFactor;
    const comp = this.ensureIndex();
    const rng = this.world.rng;
    const g = this.world.grid;
    for (const home of this.world.buildings.list) {
      if (home.kind !== 'home' || home.facing === -1) continue;
      const p = capacityOf(home) * DENSITY_TRIP_FACTOR[home.level] * TRIP_RATE * this.rateScale * this.timeScale * suppress * dt;
      if (!rng.chance(p)) continue;
      const a = this.world.buildings.accessTile(home)!;
      const group = this.destByComp.get(comp[g.idx(a.x, a.z)]);
      if (!group) continue;
      const toShop = rng.chance(0.3) && group.kinds.shop.length > 0;
      const dest = this.pickWeighted(toShop ? group.kinds.shop : group.kinds.work, home);
      if (!dest) continue;
      this.request({ from: home.id, to: dest.id, purpose: toShop ? 'shop' : 'commute' });
    }
  }

  update(dt: number): void {
    const now = this.traffic.time;
    this.acc += dt;
    if (this.acc >= 0.5) {
      this.generate(this.acc);
      this.acc = 0;
    }
    // Return trips that are due.
    for (let i = this.scheduled.length - 1; i >= 0; i--) {
      if (this.scheduled[i].at <= now) {
        this.request(this.scheduled[i].trip);
        this.scheduled.splice(i, 1);
      }
    }
    // Try to place queued vehicles.
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      const color = CAR_COLORS[this.world.rng.int(CAR_COLORS.length)];
      if (this.traffic.spawn(p.path, { color, trip: p.trip })) {
        this.pending.splice(i, 1);
      } else if (now - p.queuedAt > SPAWN_TIMEOUT) {
        this.pending.splice(i, 1);
        this.recordFailure();
      }
    }
  }

  get queued(): number {
    return this.pending.length;
  }

  onArrive(v: Vehicle): void {
    const trip = v.trip as Trip | undefined;
    if (!trip) return;
    this.complete(trip, v.idealTime, this.traffic.time - v.startTime, v.path.length);
  }

  /** Record a finished trip (any mode): flow score, fare, and the return trip. */
  complete(trip: Trip, idealTime: number, actualTime: number, distance: number, fareBonus = 1): void {
    const ratio = Math.min(1, idealTime / Math.max(0.001, actualTime));
    this.stats.flow = this.stats.flow * 0.95 + ratio * 0.05;
    this.stats.completed++;
    const fare = (2 + 0.25 * distance) * fareBonus;
    this.stats.income += fare;
    this.world.earn(fare);
    if (trip.event !== undefined) this.onEventArrival?.(trip);
    if (trip.purpose !== 'return') {
      const delay = trip.purpose === 'shop' ? 6 + this.world.rng.next() * 8 : 15 + this.world.rng.next() * 20;
      this.scheduled.push({ at: this.traffic.time + delay, trip: { from: trip.to, to: trip.from, purpose: 'return' } });
    }
  }

  onGiveUp(): void {
    this.recordFailure();
  }

  recordFailure(): void {
    this.stats.gaveUp++;
    this.stats.flow *= 0.97;
  }
}
