import { Building } from './buildings';
import { Grid } from './grid';
import { findPath, roadComponents } from './pathfind';
import { TrafficSim } from './traffic';
import { Trip, TripManager } from './trips';
import { Vehicle } from './vehicle';
import { World } from './world';

/** Max Manhattan distance a resident will walk to or from a stop. */
export const WALK_RADIUS = 3;
export const BUS_CAPACITY = 20;
export const BUS_COLOR = 0xf2a900;
/** Share of eligible trips that take the bus. */
export const BUS_SHARE = 0.6;
/** Passengers leave the stop after waiting this long (s). */
export const WAIT_GIVE_UP = 90;
export const BUS_UPKEEP = 1.5;
const MAX_BUSES_PER_LINE = 6;

export interface Passenger {
  trip: Trip;
  dest: number;
  since: number;
  ideal: number;
  distance: number;
  line: number;
}

export interface BusLine {
  id: number;
  stops: number[];
  route: number[];
  buses: number;
}

interface BusPayload {
  line: number;
  onboard: Passenger[];
}

interface PendingBus {
  line: number;
  at: number;
}

/** Nearby stop of a given kind within walking distance of a building. */
export function nearestStop(grid: Grid, stops: Iterable<number>, b: Building, radius = WALK_RADIUS): number {
  let best = -1;
  let bestD = Infinity;
  for (const s of stops) {
    const d = Math.abs(grid.xOf(s) - b.x) + Math.abs(grid.zOf(s) - b.z);
    if (d <= radius && d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/** Order stops into a short loop with a nearest-neighbour tour from the first one. */
export function orderStops(grid: Grid, stops: number[]): number[] {
  if (stops.length <= 2) return [...stops];
  const left = stops.slice(1);
  const out = [stops[0]];
  while (left.length) {
    const cur = out[out.length - 1];
    let bi = 0;
    let bd = Infinity;
    left.forEach((s, i) => {
      const d = Math.abs(grid.xOf(s) - grid.xOf(cur)) + Math.abs(grid.zOf(s) - grid.zOf(cur));
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    out.push(left.splice(bi, 1)[0]);
  }
  return out;
}

/** Bus lines, buses and their passengers. */
export class TransitSystem {
  lines: BusLine[] = [];
  readonly waiting = new Map<number, Passenger[]>();
  private pending: PendingBus[] = [];
  private lineOfStop = new Map<number, number>();
  private checkTimer = 0;
  enabled = () => true;
  stats = { riders: 0 };

  constructor(
    private world: World,
    private traffic: TrafficSim,
    private trips: TripManager,
  ) {
    trips.modes.push((trip, from, to) => this.choose(trip, from, to));
    world.events.on('stopsChanged', () => this.rebuild());
    world.events.on('roadsChanged', () => this.rebuild());
  }

  get busCount(): number {
    return this.lines.reduce((n, l) => n + l.buses, 0);
  }

  private busStops(): number[] {
    const out: number[] = [];
    for (const [idx, kind] of this.world.stops) if (kind === 'bus') out.push(idx);
    return out;
  }

  /** Recompute lines from the current stops and restart the buses. */
  rebuild(): void {
    const g = this.world.grid;
    // Passengers on removed buses or at removed stops give up.
    for (const v of [...this.traffic.vehicles]) {
      if (v.kind !== 'bus') continue;
      for (const p of (v.trip as BusPayload).onboard) this.fail(p);
      this.traffic.remove(v);
    }
    this.pending = [];
    this.lines = [];
    this.lineOfStop.clear();
    const comp = roadComponents(g);
    const groups = new Map<number, number[]>();
    for (const s of this.busStops()) {
      const c = comp[s];
      if (c < 0) continue;
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c)!.push(s);
    }
    for (const stops of groups.values()) {
      if (stops.length < 2) continue;
      const ordered = orderStops(g, stops);
      const route: number[] = [ordered[0]];
      let ok = true;
      for (let i = 0; i < ordered.length; i++) {
        const a = ordered[i];
        const b = ordered[(i + 1) % ordered.length];
        const leg = findPath(g, a, b);
        if (!leg) {
          ok = false;
          break;
        }
        route.push(...leg.slice(1));
      }
      if (!ok || route.length < 3) continue;
      const id = this.lines.length;
      const buses = Math.min(MAX_BUSES_PER_LINE, Math.ceil(ordered.length / 3));
      this.lines.push({ id, stops: ordered, route, buses });
      for (const s of ordered) this.lineOfStop.set(s, id);
      const headway = route.length / 1.4 / buses;
      for (let i = 0; i < buses; i++) this.pending.push({ line: id, at: this.traffic.time + i * headway });
    }
    // Waiting passengers whose stop lost its line give up.
    for (const [stop, list] of this.waiting) {
      if (this.lineOfStop.has(stop)) {
        const line = this.lineOfStop.get(stop)!;
        const keep = list.filter((p) => p.line === line && this.lineOfStop.get(p.dest) === line);
        for (const p of list) if (!keep.includes(p)) this.fail(p);
        this.waiting.set(stop, keep);
      } else {
        for (const p of list) this.fail(p);
        this.waiting.delete(stop);
      }
    }
  }

  private fail(_p: Passenger): void {
    this.trips.recordFailure();
  }

  /** Mode choice: take the bus if both ends are near stops on the same line. */
  choose(trip: Trip, from: Building, to: Building): boolean {
    if (!this.enabled() || this.lines.length === 0) return false;
    const g = this.world.grid;
    const stops = [...this.lineOfStop.keys()];
    const a = nearestStop(g, stops, from);
    const b = nearestStop(g, stops, to);
    if (a < 0 || b < 0 || a === b) return false;
    const line = this.lineOfStop.get(a)!;
    if (this.lineOfStop.get(b) !== line) return false;
    if (!this.world.rng.chance(BUS_SHARE)) return false;
    const distance = Math.abs(from.x - to.x) + Math.abs(from.z - to.z);
    const p: Passenger = { trip, dest: b, since: this.traffic.time, ideal: distance / 1.8 + 4, distance, line };
    if (!this.waiting.has(a)) this.waiting.set(a, []);
    this.waiting.get(a)!.push(p);
    return true;
  }

  private spawnBus(line: BusLine): boolean {
    const stopsOnRoute: { k: number; duration: number }[] = [];
    const set = new Set(line.stops);
    for (let k = 1; k < line.route.length - 1; k++) if (set.has(line.route[k])) stopsOnRoute.push({ k, duration: 1.5 });
    const payload: BusPayload = { line: line.id, onboard: [] };
    const v = this.traffic.spawn(line.route, { kind: 'bus', color: BUS_COLOR, stops: stopsOnRoute, trip: payload });
    if (!v) return false;
    this.serve(v, line.route[0]);
    return true;
  }

  /** Unload and load passengers at a stop; sets the dwell time. */
  private serve(v: Vehicle, stop: number): void {
    const bus = v.trip as BusPayload;
    let moved = 0;
    const now = this.traffic.time;
    const staying: Passenger[] = [];
    for (const p of bus.onboard) {
      if (p.dest === stop) {
        this.trips.complete(p.trip, p.ideal, now - p.since, p.distance);
        this.stats.riders++;
        moved++;
      } else staying.push(p);
    }
    bus.onboard = staying;
    const queue = this.waiting.get(stop);
    if (queue) {
      while (queue.length && bus.onboard.length < BUS_CAPACITY) {
        const p = queue.shift()!;
        if (p.line !== bus.line) {
          this.fail(p);
          continue;
        }
        bus.onboard.push(p);
        moved++;
      }
    }
    v.dwell = 1.2 + 0.1 * moved;
  }

  onStop(v: Vehicle): void {
    if (v.kind !== 'bus') return;
    this.serve(v, v.path[v.k]);
  }

  /** A bus finished its loop: hand passengers over to a fresh lap. */
  onBusEnd(v: Vehicle, arrived: boolean): void {
    const bus = v.trip as BusPayload;
    const line = this.lines[bus.line];
    if (!line) return;
    if (arrived) {
      // Keep riders on board: respawn immediately and serve the terminal.
      const stopsOnRoute: { k: number; duration: number }[] = [];
      const set = new Set(line.stops);
      for (let k = 1; k < line.route.length - 1; k++) if (set.has(line.route[k])) stopsOnRoute.push({ k, duration: 1.5 });
      const nv = this.traffic.spawn(line.route, { kind: 'bus', color: BUS_COLOR, stops: stopsOnRoute, trip: bus });
      if (nv) {
        this.serve(nv, line.route[0]);
        return;
      }
    }
    for (const p of bus.onboard) this.fail(p);
    this.pending.push({ line: line.id, at: this.traffic.time + 1 });
  }

  update(dt: number): void {
    const now = this.traffic.time;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      if (p.at > now) continue;
      const line = this.lines[p.line];
      if (!line || this.spawnBus(line)) this.pending.splice(i, 1);
      else p.at = now + 0.5;
    }
    this.checkTimer += dt;
    if (this.checkTimer >= 1) {
      this.checkTimer = 0;
      for (const [stop, list] of this.waiting) {
        const keep: Passenger[] = [];
        for (const p of list) {
          if (now - p.since < WAIT_GIVE_UP) keep.push(p);
          else this.fail(p);
        }
        if (keep.length !== list.length) this.waiting.set(stop, keep);
      }
    }
  }

  waitingAt(stop: number): number {
    return this.waiting.get(stop)?.length ?? 0;
  }
}
