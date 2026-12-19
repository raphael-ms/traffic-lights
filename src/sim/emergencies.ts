import { Building } from './buildings';
import { Emitter } from './events';
import { DX, DZ } from './grid';
import { findPath, roadComponents } from './pathfind';
import { TrafficSim } from './traffic';
import { Vehicle } from './vehicle';
import { World } from './world';

/** Seconds between calls: a random value in this range. */
export const EMERGENCY_GAP: [number, number] = [140, 240];
/** Response target: this many times the free-flow drive, plus a fixed margin. */
export const TARGET_FACTOR = 1.6;
export const TARGET_MARGIN = 6;
/** Paid for a response within the target. */
export const ON_TIME_BONUS = 150;
/** Closest an ambulance starts to the call, in road tiles (Manhattan). */
const MIN_DISTANCE = 6;
export const AMBULANCE_COLOR = 0xf8f9fa;

export interface Emergency {
  id: number;
  /** Building tile where help is needed. */
  x: number;
  z: number;
  building: number;
  calledAt: number;
  /** Seconds allowed for an on-time response. */
  target: number;
  vehicle: Vehicle | null;
  /** Set when the ambulance arrives or gives up. */
  response?: number;
  onTime?: boolean;
}

export interface EmergencyStats {
  calls: number;
  onTime: number;
  late: number;
  /** Sum of response times (s), for the average. */
  totalResponse: number;
}

export type EmergencyEvents = {
  dispatched: Emergency;
  resolved: Emergency;
};

/** Payload on an ambulance so the game knows which call it serves. */
export interface AmbulanceTrip {
  emergency: number;
}

export function isAmbulanceTrip(t: unknown): t is AmbulanceTrip {
  return typeof t === 'object' && t !== null && 'emergency' in t;
}

/**
 * Emergency calls: now and then someone needs help at a building, and an
 * ambulance races across the network to reach it. Ambulances may run red
 * lights, but they still queue behind traffic, so jams cost lives (and money).
 */
export class Emergencies {
  readonly events = new Emitter<EmergencyEvents>();
  readonly stats: EmergencyStats = { calls: 0, onTime: 0, late: 0, totalResponse: 0 };
  current: Emergency | null = null;
  nextAt: number;
  enabled: () => boolean = () => true;
  private nextId = 1;
  private retry = 0;

  constructor(
    private world: World,
    private traffic: TrafficSim,
  ) {
    this.nextAt = this.gap();
  }

  private gap(): number {
    const [lo, hi] = EMERGENCY_GAP;
    return lo + this.world.rng.next() * (hi - lo);
  }

  get averageResponse(): number {
    const n = this.stats.onTime + this.stats.late;
    return n > 0 ? this.stats.totalResponse / n : 0;
  }

  update(now: number): void {
    if (this.current) return;
    if (now < this.nextAt) return;
    if (!this.enabled()) {
      this.nextAt = now + this.gap();
      return;
    }
    if (this.dispatch(now)) {
      this.nextAt = now + this.gap();
      this.retry = 0;
    } else {
      // No room to start, or no reachable building: try again soon, then give up for a while.
      this.retry++;
      this.nextAt = now + (this.retry < 5 ? 3 : this.gap());
      if (this.retry >= 5) this.retry = 0;
    }
  }

  /** Start a call now. Returns null when no ambulance can reach anyone. */
  dispatch(now: number): Emergency | null {
    const grid = this.world.grid;
    const buildings = this.world.buildings.list.filter((b) => b.facing !== -1);
    if (buildings.length === 0) return null;
    const comp = roadComponents(grid);
    for (let tries = 0; tries < 6; tries++) {
      const b: Building = buildings[this.world.rng.int(buildings.length)];
      const dest = grid.idx(b.x + DX[b.facing as number], b.z + DZ[b.facing as number]);
      const start = this.pickStart(dest, comp);
      if (start < 0) continue;
      const path = findPath(grid, start, dest);
      if (!path || path.length < 3) continue;
      const trip: AmbulanceTrip = { emergency: this.nextId };
      const v = this.traffic.spawn(path, { kind: 'ambulance', color: AMBULANCE_COLOR, trip });
      if (!v) continue;
      const e: Emergency = {
        id: this.nextId++,
        x: b.x,
        z: b.z,
        building: b.id,
        calledAt: now,
        target: Math.round(v.idealTime * TARGET_FACTOR + TARGET_MARGIN),
        vehicle: v,
      };
      this.current = e;
      this.stats.calls++;
      this.events.emit('dispatched', e);
      return e;
    }
    return null;
  }

  /** A far-ish road tile on the same network as the call: the ambulance base. */
  private pickStart(dest: number, comp: Int32Array): number {
    const grid = this.world.grid;
    const c = comp[dest];
    if (c < 0) return -1;
    const dx = grid.xOf(dest);
    const dz = grid.zOf(dest);
    let best = -1;
    let bestD = -1;
    for (let i = 0; i < 60; i++) {
      const t = this.world.rng.int(comp.length);
      if (comp[t] !== c) continue;
      const d = Math.abs(grid.xOf(t) - dx) + Math.abs(grid.zOf(t) - dz);
      // Prefer a middling distance: far enough to matter, not across the whole map.
      const score = d >= MIN_DISTANCE ? 40 - Math.abs(d - 14) : -1;
      if (score > bestD) {
        bestD = score;
        best = t;
      }
    }
    return bestD >= 0 ? best : -1;
  }

  onArrive(v: Vehicle, now: number): void {
    this.resolve(v, now, true);
  }

  onGiveUp(v: Vehicle, now: number): void {
    this.resolve(v, now, false);
  }

  private resolve(v: Vehicle, now: number, arrived: boolean): void {
    const e = this.current;
    if (!e || !isAmbulanceTrip(v.trip) || v.trip.emergency !== e.id) return;
    this.current = null;
    e.vehicle = null;
    e.response = now - e.calledAt;
    e.onTime = arrived && e.response <= e.target;
    if (e.onTime) {
      this.stats.onTime++;
      this.world.earn(ON_TIME_BONUS);
    } else this.stats.late++;
    this.stats.totalResponse += e.response;
    const secs = Math.round(e.response);
    const text = !arrived
      ? '🚑 The ambulance was stuck in traffic and never arrived.'
      : e.onTime
        ? `🚑 Ambulance arrived in ${secs}s (target ${e.target}s). +$${ON_TIME_BONUS}`
        : `🚑 Ambulance arrived late: ${secs}s against a ${e.target}s target. Clear its route!`;
    this.world.events.emit('message', { text, kind: e.onTime ? 'good' : 'warn' });
    this.events.emit('resolved', e);
  }

  /** Drop the call if its ambulance vanished (e.g. its road was bulldozed). */
  sweep(now: number): void {
    const e = this.current;
    if (e?.vehicle && !this.traffic.vehicles.includes(e.vehicle)) this.resolve(e.vehicle, now, false);
  }
}
