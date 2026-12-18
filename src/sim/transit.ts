import { Building } from './buildings';
import { Grid } from './grid';
import { findPath, roadComponents } from './pathfind';
import { TrafficSim } from './traffic';
import { Trip, TripManager } from './trips';
import { Vehicle } from './vehicle';
import { World } from './world';

/** Max Manhattan distance a resident will walk to or from a stop. */
export const WALK_RADIUS = 4;
/** Most lines one journey may use (so at most two transfers). */
export const MAX_LINES_PER_JOURNEY = 3;
export const BUS_CAPACITY = 20;
export const BUS_COLOR = 0xf2a900;
/** Share of eligible trips that take the bus. */
export const BUS_SHARE = 0.7;
/** Passengers leave the stop after waiting this long (s). */
export const WAIT_GIVE_UP = 90;
export const BUS_UPKEEP = 1.5;
const MAX_BUSES_PER_LINE = 4;
/** Longest line, in stops. Bigger networks are split into overlapping lines. */
export const MAX_STOPS_PER_LINE = 8;

/**
 * Split a stop tour into lines of at most `max` stops. Consecutive lines share
 * an end stop so the network stays connected.
 */
export function splitLines(ordered: number[], max = MAX_STOPS_PER_LINE): number[][] {
  if (ordered.length <= max) return [ordered];
  const out: number[][] = [];
  for (let i = 0; i < ordered.length - 1; i += max - 1) {
    const chunk = ordered.slice(i, i + max);
    if (chunk.length < 2) break;
    out.push(chunk);
  }
  // Fold a tiny tail into the previous line.
  const last = out[out.length - 1];
  if (out.length > 1 && last.length < 3) {
    out.pop();
    out[out.length - 1].push(...last.slice(1));
  }
  return out;
}

export interface Passenger {
  trip: Trip;
  dest: number;
  since: number;
  /** When the rider started waiting at the current stop. */
  waitSince: number;
  ideal: number;
  distance: number;
  /** Line and alighting stop of the current leg. */
  line: number;
  /** Legs still to ride after the current one (transfers). */
  legs: { line: number; to: number }[];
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
  /** Lines serving each stop. */
  private linesAtStop = new Map<number, number[]>();
  private checkTimer = 0;
  enabled = () => true;
  stats = { riders: 0, transfers: 0 };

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
    this.linesAtStop.clear();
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
      for (const ordered of splitLines(orderStops(g, stops))) this.addLine(ordered);
    }
    // Waiting passengers whose line is gone give up.
    for (const [stop, list] of this.waiting) {
      const keep = list.filter((p) => this.servesBoth(p.line, stop, p.dest) && p.legs.every((l) => !!this.lines[l.line]));
      for (const p of list) if (!keep.includes(p)) this.fail(p);
      if (keep.length) this.waiting.set(stop, keep);
      else this.waiting.delete(stop);
    }
  }

  private servesBoth(line: number, a: number, b: number): boolean {
    const at = this.linesAtStop.get(a);
    const bt = this.linesAtStop.get(b);
    return !!at && !!bt && at.includes(line) && bt.includes(line);
  }

  private addLine(ordered: number[]): void {
    const g = this.world.grid;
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
    if (!ok || route.length < 3) return;
    const id = this.lines.length;
    const buses = Math.min(MAX_BUSES_PER_LINE, Math.ceil(ordered.length / 2));
    this.lines.push({ id, stops: ordered, route, buses });
    for (const s of ordered) {
      if (!this.linesAtStop.has(s)) this.linesAtStop.set(s, []);
      this.linesAtStop.get(s)!.push(id);
    }
    const headway = route.length / 1.4 / buses;
    for (let i = 0; i < buses; i++) this.pending.push({ line: id, at: this.traffic.time + i * headway });
  }

  private fail(_p: Passenger): void {
    this.trips.recordFailure();
  }

  /** Mode choice: take the bus if both ends are near stops on the same line. */
  choose(trip: Trip, from: Building, to: Building): boolean {
    if (!this.enabled() || this.lines.length === 0) return false;
    const journey = this.plan(from, to);
    if (!journey || !this.world.rng.chance(BUS_SHARE)) return false;
    const distance = Math.abs(from.x - to.x) + Math.abs(from.z - to.z);
    const [first, ...rest] = journey.legs;
    const p: Passenger = {
      trip,
      dest: first.to,
      since: this.traffic.time,
      waitSince: this.traffic.time,
      ideal: distance / 1.8 + 4 + 4 * rest.length,
      distance,
      line: first.line,
      legs: rest,
    };
    if (!this.waiting.has(journey.board)) this.waiting.set(journey.board, []);
    this.waiting.get(journey.board)!.push(p);
    return true;
  }

  /**
   * Plan a journey with the fewest lines (breadth-first over lines that share
   * stops). Returns the boarding stop and the legs to ride, or null.
   */
  plan(from: Building, to: Building): { board: number; legs: { line: number; to: number }[] } | null {
    const g = this.world.grid;
    const startStop = new Map<number, number>();
    const endStop = new Map<number, number>();
    for (const line of this.lines) {
      const a = nearestStop(g, line.stops, from);
      if (a >= 0) startStop.set(line.id, a);
      const b = nearestStop(g, line.stops, to);
      if (b >= 0) endStop.set(line.id, b);
    }
    if (startStop.size === 0 || endStop.size === 0) return null;
    const prev = new Map<number, { line: number; via: number } | null>();
    let frontier = [...startStop.keys()];
    for (const l of frontier) prev.set(l, null);
    for (let depth = 1; depth <= MAX_LINES_PER_JOURNEY && frontier.length; depth++) {
      for (const l of frontier) {
        if (!endStop.has(l)) continue;
        // Rebuild the chain of lines back to a starting line.
        const chain: { line: number; via: number }[] = [];
        let cur = l;
        let step = prev.get(cur);
        while (step) {
          chain.unshift({ line: cur, via: step.via });
          cur = step.line;
          step = prev.get(cur);
        }
        const board = startStop.get(cur)!;
        const legs: { line: number; to: number }[] = [];
        let line = cur;
        for (const c of chain) {
          legs.push({ line, to: c.via });
          line = c.line;
        }
        legs.push({ line, to: endStop.get(l)! });
        if (legs.length === 1 && legs[0].to === board) continue;
        if (legs.some((leg, i) => leg.to === (i === 0 ? board : legs[i - 1].to))) continue;
        return { board, legs };
      }
      const next: number[] = [];
      for (const l of frontier) {
        for (const s of this.lines[l].stops) {
          for (const m of this.linesAtStop.get(s) ?? []) {
            if (prev.has(m)) continue;
            prev.set(m, { line: l, via: s });
            next.push(m);
          }
        }
      }
      frontier = next;
    }
    return null;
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
      if (p.dest !== stop) {
        staying.push(p);
        continue;
      }
      moved++;
      const next = p.legs.shift();
      if (next) {
        // Transfer: wait here for the next line.
        p.line = next.line;
        p.dest = next.to;
        p.waitSince = now;
        if (!this.waiting.has(stop)) this.waiting.set(stop, []);
        this.waiting.get(stop)!.push(p);
        this.stats.transfers++;
      } else {
        this.trips.complete(p.trip, p.ideal, now - p.since, p.distance);
        this.stats.riders++;
      }
    }
    bus.onboard = staying;
    const queue = this.waiting.get(stop);
    if (queue) {
      // Board riders for this line; riders for other lines keep waiting.
      const rest: Passenger[] = [];
      for (const p of queue) {
        if (p.line === bus.line && bus.onboard.length < BUS_CAPACITY) {
          bus.onboard.push(p);
          moved++;
        } else rest.push(p);
      }
      this.waiting.set(stop, rest);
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
          if (now - p.waitSince < WAIT_GIVE_UP) keep.push(p);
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
