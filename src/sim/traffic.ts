import { Dir, Grid, tileCenter, turnLeft } from './grid';
import { Junctions } from './junctions';
import { dirBetween, laneCurve, LaneCurve, LanePos, roundaboutCurve, sampleCurve, Vec2 } from './lanes';
import { VEHICLE_SPECS, Vehicle, VehicleKind } from './vehicle';

const ACCEL = 2.2;
const BRAKE = 6;
const MIN_GAP = 0.07;
/** Distance before the stop line at which a vehicle asks to enter a junction. */
const COMMIT_DIST = 0.7;
/** Seconds stopped before a vehicle gives up and leaves the map. */
export const GIVE_UP_AFTER = 60;
/** Expected delay per junction crossed that does not count against traffic flow (s). */
export const JUNCTION_ALLOWANCE = 1.5;
/** Fixed allowance per trip for pulling out and parking (s). */
export const TRIP_SLACK = 2;
/** Weight of each new vehicle in a junction's average delay. */
const DELAY_EMA = 0.08;

export interface SpawnOptions {
  kind?: VehicleKind;
  color?: number;
  /** Fraction of the last tile's lane length where the trip ends (default 0.5). */
  endFrac?: number;
  stops?: { k: number; duration: number }[];
  trip?: unknown;
}

export interface TrafficCallbacks {
  onArrive?(v: Vehicle, now: number): void;
  onGiveUp?(v: Vehicle, now: number): void;
  /** Called when a vehicle reaches one of its stops (before dwelling). */
  onStop?(v: Vehicle, stopIndex: number, now: number): void;
}

/** Microscopic traffic simulation on the tile road grid. */
export class TrafficSim {
  /** Multiplier on every vehicle's top speed (weather). */
  speedFactor = 1;
  readonly vehicles: Vehicle[] = [];
  readonly junctions = new Junctions();
  /** Average control delay per junction tile, seconds. */
  readonly junctionDelay = new Map<number, number>();
  time = 0;
  private nextId = 1;
  /** Vehicles per tile, rebuilt every step. */
  private onTile: Vehicle[][];
  private touched: number[] = [];
  private tmp: Vec2 = { x: 0, z: 0 };
  /** Smoothed vehicle count per tile, used for congestion-aware routing. */
  readonly density: Float32Array;
  /** Avenue tiles (two lanes each way). Shared with the world. */
  avenues: Set<number> = new Set();

  constructor(
    private grid: Grid,
    private cb: TrafficCallbacks = {},
  ) {
    const n = grid.width * grid.height;
    this.onTile = Array.from({ length: n }, () => []);
    this.density = new Float32Array(n);
  }

  /** Lane curve for a movement through a tile (roundabouts circle the island). */
  curveAt(tile: number, inDir: Dir, outDir: Dir, li: LanePos = 0, lo: LanePos = 0): LaneCurve {
    return this.junctions.isRoundabout(tile) ? roundaboutCurve(inDir, outDir, li, lo) : laneCurve(inDir, outDir, li, lo);
  }

  /** Two lanes each way across the edge between tiles a and b? */
  private wide(a: number, b: number): boolean {
    return this.avenues.has(a) && this.avenues.has(b);
  }

  /** Same lane on the same tile: they must keep their distance. */
  private sameLane(a: Vehicle, b: Vehicle): boolean {
    return a.inDir === b.inDir && (a.inLane === b.inLane || a.outLane === b.outLane);
  }

  /**
   * Choose the lane at the exit edge of path tile k. On avenues, keep the
   * current lane unless the other one has clearly more room, and move to the
   * inner lane before a left turn (kerb lane before a right turn) at the next
   * tile.
   */
  private pickExitLane(v: Vehicle, k: number): LanePos {
    if (k + 1 >= v.path.length) return v.inLane;
    const a = v.path[k];
    const b = v.path[k + 1];
    if (!this.wide(a, b)) return 0;
    const outDir = this.dirsAt(v.path, k).outDir;
    const current: LanePos = v.inLane === 0 ? 1 : v.inLane;
    let turnPref: LanePos | 0 = 0;
    if (k + 2 < v.path.length && this.isJunction(b)) {
      const nd = this.dirsAt(v.path, k + 1);
      if (nd.outDir === turnLeft(nd.inDir)) turnPref = 2;
      else if (nd.outDir !== nd.inDir) turnPref = 1;
    }
    const score = (l: LanePos) =>
      Math.min(this.laneEntryRoom(b, outDir, l, v), 2) + (l === current ? 0.3 : 0) + (l === turnPref ? 1 : 0);
    return score(1) >= score(2) ? 1 : 2;
  }

  private countJunctions(path: number[]): number {
    let n = 0;
    for (let i = 1; i < path.length - 1; i++) if (this.isJunction(path[i])) n++;
    return n;
  }

  /** A road tile is a junction when three or more roads meet there. */
  isJunction(tile: number): boolean {
    return this.grid.roadNeighborCount(this.grid.xOf(tile), this.grid.zOf(tile)) >= 3;
  }

  private dirsAt(path: number[], k: number): { inDir: Dir; outDir: Dir } {
    const g = this.grid;
    const at = (i: number) => [g.xOf(path[i]), g.zOf(path[i])] as const;
    let inDir: Dir;
    let outDir: Dir;
    if (k > 0) {
      const [ax, az] = at(k - 1);
      const [bx, bz] = at(k);
      inDir = dirBetween(ax, az, bx, bz);
    } else {
      const [ax, az] = at(0);
      const [bx, bz] = at(1);
      inDir = dirBetween(ax, az, bx, bz);
    }
    if (k < path.length - 1) {
      const [ax, az] = at(k);
      const [bx, bz] = at(k + 1);
      outDir = dirBetween(ax, az, bx, bz);
    } else outDir = inDir;
    return { inDir, outDir };
  }

  /** Is there room to place a vehicle of `length` at arc s on tile/inDir? */
  private hasRoom(tile: number, inDir: Dir, lane: LanePos, s: number, length: number): boolean {
    for (const o of this.vehicles) {
      if (o.path[o.k] !== tile || o.inDir !== inDir || o.inLane !== lane) continue;
      if (Math.abs(o.s - s) < (o.length + length) / 2 + MIN_GAP) return false;
    }
    return true;
  }

  /** Spawn a vehicle at the middle of path[0]. Returns null if there is no room. */
  spawn(path: number[], opts: SpawnOptions = {}): Vehicle | null {
    if (path.length < 2) return null;
    const kind = opts.kind ?? 'car';
    const spec = VEHICLE_SPECS[kind];
    const { inDir, outDir } = this.dirsAt(path, 0);
    // On avenues, start in the kerb lane, or the inner lane if the kerb lane is taken.
    const candidates: LanePos[] = this.avenues.has(path[0]) ? [1, 2] : [0];
    const wideOut = path.length > 1 && this.wide(path[0], path[1]);
    let inLane: LanePos | -1 = -1;
    let curve = this.curveAt(path[0], inDir, outDir);
    let s = 0;
    for (const lane of candidates) {
      const out: LanePos = wideOut ? lane : 0;
      const c = this.curveAt(path[0], inDir, outDir, lane, out);
      if (this.hasRoom(path[0], inDir, lane, c.length * 0.5, spec.length)) {
        inLane = lane;
        curve = c;
        s = c.length * 0.5;
        break;
      }
    }
    if (inLane === -1) return null;
    const outLane: LanePos = wideOut ? inLane : 0;
    const last = this.dirsAt(path, path.length - 1);
    const endCurve = this.curveAt(path[path.length - 1], last.inDir, last.outDir);
    const v: Vehicle = {
      id: this.nextId++,
      kind,
      path,
      k: 0,
      s,
      v: 0,
      inDir,
      outDir,
      curve,
      inLane,
      outLane,
      length: spec.length,
      maxSpeed: spec.maxSpeed,
      color: opts.color ?? 0xffffff,
      committed: -1,
      waitStart: -1,
      tileEnteredAt: this.time,
      stuckTime: 0,
      dwell: 0,
      stops: opts.stops ? [...opts.stops] : [],
      endS: endCurve.length * (opts.endFrac ?? 0.5),
      startTime: this.time,
      idealTime: (path.length - 1) / (spec.maxSpeed * this.speedFactor) + JUNCTION_ALLOWANCE * this.countJunctions(path) + TRIP_SLACK,
      trip: opts.trip,
      x: 0,
      z: 0,
      heading: 0,
    };
    if (this.isJunction(path[0])) this.junctions.commit(v, path[0], inDir, outDir);
    this.vehicles.push(v);
    this.updatePose(v);
    return v;
  }

  remove(v: Vehicle): void {
    this.junctions.release(v);
    const i = this.vehicles.indexOf(v);
    if (i >= 0) this.vehicles.splice(i, 1);
  }

  clear(): void {
    for (const v of [...this.vehicles]) this.remove(v);
  }

  private updatePose(v: Vehicle): void {
    const g = this.grid;
    const tile = v.path[v.k];
    const c = tileCenter(g, g.xOf(tile), g.zOf(tile));
    v.heading = sampleCurve(v.curve, v.s, this.tmp);
    v.x = c.x + this.tmp.x;
    v.z = c.z + this.tmp.z;
  }

  private index(): void {
    for (const t of this.touched) this.onTile[t].length = 0;
    this.touched.length = 0;
    for (const v of this.vehicles) {
      const t = v.path[v.k];
      if (this.onTile[t].length === 0) this.touched.push(t);
      this.onTile[t].push(v);
    }
  }

  /** Free distance in the lane entering `tile` in direction inDir (from its entry edge). */
  laneEntryRoom(tile: number, inDir: Dir, lane: LanePos = 0, ignore?: Vehicle): number {
    let room = Infinity;
    for (const o of this.onTile[tile]) {
      if (o === ignore || o.inDir !== inDir || o.inLane !== lane) continue;
      room = Math.min(room, o.s - o.length / 2);
    }
    return room;
  }

  /** Distance to the nearest obstacle ahead (vehicle bumper or stop line). */
  private gapAhead(v: Vehicle): number {
    const tile = v.path[v.k];
    const half = v.length / 2;
    let gap = Infinity;
    /** Another vehicle is ahead of us in this lane on this tile. */
    let hasLeader = false;
    for (const o of this.onTile[tile]) {
      if (o === v || o.s <= v.s || !this.sameLane(o, v)) continue;
      hasLeader = true;
      gap = Math.min(gap, o.s - o.length / 2 - v.s - half);
    }
    // Stop for a dwell point on this tile.
    const stop = v.stops[0];
    if (stop && stop.k === v.k) gap = Math.min(gap, v.curve.length * 0.5 - v.s + MIN_GAP + 0.003);
    // Trip end on this tile.
    if (v.k === v.path.length - 1) gap = Math.min(gap, v.endS - v.s + MIN_GAP + 0.003);
    if (gap < Infinity && v.k === v.path.length - 1) return gap;

    const toEdge = v.curve.length - v.s;
    if (v.k + 1 >= v.path.length) return gap;
    const next = v.path[v.k + 1];
    const room = this.laneEntryRoom(next, v.outDir, v.outLane);
    if (room < Infinity) gap = Math.min(gap, toEdge + room - half);

    if (this.isJunction(next) && v.committed !== next) {
      const stopLine = toEdge - half - 0.02;
      // Only the head of the queue may reserve: a follower holding a reservation
      // would block its own leader forever.
      if (stopLine < COMMIT_DIST && !hasLeader) {
        const nd = this.dirsAt(v.path, v.k + 1);
        const reason = this.junctions.check(v, next, nd.inDir, nd.outDir, this.time);
        let ok = reason === 'ok';
        if (ok && v.k + 2 < v.path.length) {
          // Don't block the box: the exit lane needs room for us.
          const exit = v.path[v.k + 2];
          const exitDirs = this.dirsAt(v.path, v.k + 2);
          const wideExit = this.wide(next, exit);
          const exitRoom = wideExit
            ? Math.max(this.laneEntryRoom(exit, exitDirs.inDir, 1), this.laneEntryRoom(exit, exitDirs.inDir, 2))
            : this.laneEntryRoom(exit, exitDirs.inDir, 0);
          const promised = this.junctions.committedLengthToward(next, nd.outDir) / (wideExit ? 2 : 1);
          const free = Math.min(exitRoom, this.curveAt(exit, exitDirs.inDir, exitDirs.outDir).length) - promised;
          ok = free >= v.length + MIN_GAP;
        }
        if (ok) {
          if (v.committed >= 0) this.junctions.release(v);
          this.junctions.commit(v, next, nd.inDir, nd.outDir);
          this.recordDelay(v, next);
        } else {
          if (reason !== 'ok') this.junctions.noteWaiting(v, next, nd.inDir, this.time);
          gap = Math.min(gap, stopLine);
        }
      } else {
        gap = Math.min(gap, stopLine);
      }
    }
    return gap;
  }

  /**
   * Control delay at a junction: time spent on the approach tile beyond what
   * driving it at free speed would take. Kept as a moving average per junction.
   */
  private recordDelay(v: Vehicle, junction: number): void {
    const free = v.curve.length / (v.maxSpeed * this.speedFactor);
    const delay = Math.max(0, this.time - v.tileEnteredAt - free);
    const prev = this.junctionDelay.get(junction);
    this.junctionDelay.set(junction, prev === undefined ? delay : prev * (1 - DELAY_EMA) + delay * DELAY_EMA);
  }

  /** Advance the simulation by dt seconds. */
  step(dt: number): void {
    this.time += dt;
    this.index();
    const done: { v: Vehicle; arrived: boolean }[] = [];
    for (const v of this.vehicles) {
      if (v.dwell > 0) {
        v.dwell -= dt;
        v.v = 0;
        continue;
      }
      const gap = this.gapAhead(v);
      const target = gap <= MIN_GAP ? 0 : Math.min(v.maxSpeed * this.speedFactor, Math.sqrt(2 * BRAKE * (gap - MIN_GAP)));
      v.v = v.v < target ? Math.min(target, v.v + ACCEL * dt) : target;
      v.s += Math.min(v.v * dt, Math.max(0, gap));

      if (v.v < 0.05) v.stuckTime += dt;
      else v.stuckTime = 0;

      // Reached a stop on this tile?
      const stop = v.stops[0];
      if (stop && stop.k === v.k && v.s >= v.curve.length * 0.5 - 0.002) {
        v.stops.shift();
        v.dwell = stop.duration;
        this.cb.onStop?.(v, 0, this.time);
      }
      if (v.k === v.path.length - 1) {
        if (v.s >= v.endS - 0.002) done.push({ v, arrived: true });
      } else if (v.s >= v.curve.length) {
        v.s -= v.curve.length;
        const leaving = v.path[v.k];
        v.k++;
        v.tileEnteredAt = this.time;
        const d = this.dirsAt(v.path, v.k);
        v.inDir = d.inDir;
        v.outDir = d.outDir;
        v.inLane = v.outLane;
        v.outLane = this.pickExitLane(v, v.k);
        v.curve = this.curveAt(v.path[v.k], d.inDir, d.outDir, v.inLane, v.outLane);
        if (v.committed === leaving) this.junctions.release(v);
      }
      if (v.stuckTime > GIVE_UP_AFTER) done.push({ v, arrived: false });
      this.updatePose(v);
    }
    this.junctions.endTick();
    for (const { v, arrived } of done) {
      if (!this.vehicles.includes(v)) continue;
      this.remove(v);
      if (arrived) this.cb.onArrive?.(v, this.time);
      else this.cb.onGiveUp?.(v, this.time);
    }
  }

  /** Update the smoothed per-tile density (call about once a second). */
  updateDensity(): void {
    const d = this.density;
    for (let i = 0; i < d.length; i++) d[i] *= 0.6;
    for (const v of this.vehicles) d[v.path[v.k]] += 0.4;
  }

  /** Drop vehicles whose remaining path crosses a tile that is no longer road. */
  validatePaths(): Vehicle[] {
    const dropped: Vehicle[] = [];
    for (const v of [...this.vehicles]) {
      for (let i = v.k; i < v.path.length; i++) {
        const t = v.path[i];
        if (!this.grid.isRoad(this.grid.xOf(t), this.grid.zOf(t))) {
          dropped.push(v);
          this.remove(v);
          break;
        }
      }
    }
    return dropped;
  }
}
