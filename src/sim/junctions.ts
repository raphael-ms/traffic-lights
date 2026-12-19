import { Dir, opposite, turnLeft } from './grid';
import { Vehicle } from './vehicle';

/** Optional signal controller attached to a junction. */
export interface SignalControl {
  /** May a vehicle arriving from inDir (travel direction) start crossing now? */
  allows(inDir: Dir, outDir: Dir): boolean;
}

export interface JunctionState {
  /** Vehicles holding a reservation, with their travel directions. */
  committed: Map<number, { inDir: Dir; outDir: Dir; length: number; v: Vehicle }>;
  /** Oldest wait start per approach direction, from the previous tick. */
  waiting: Float64Array;
  nextWaiting: Float64Array;
  signal: SignalControl | null;
  roundabout: boolean;
}

export type DenyReason = 'ok' | 'signal' | 'conflict' | 'turn' | 'priority';

function newState(): JunctionState {
  return {
    committed: new Map(),
    waiting: new Float64Array(4).fill(Infinity),
    nextWaiting: new Float64Array(4).fill(Infinity),
    signal: null,
    roundabout: false,
  };
}

/**
 * Ring segments a roundabout movement occupies, as a 4-bit mask. Segment s is
 * the arc from side s to the next side counter-clockwise. Traffic enters on the
 * side opposite its travel direction and leaves on the outDir side.
 */
export function ringSegments(inDir: Dir, outDir: Dir): number {
  const entry = opposite(inDir);
  let n = (entry - outDir + 4) % 4;
  if (n === 0) n = 4;
  let mask = 0;
  for (let i = 0; i < n; i++) mask |= 1 << ((entry - i + 4) % 4);
  return mask;
}

/** Most vehicles allowed on one roundabout at once. */
const RING_CAPACITY = 4;

/**
 * Segments a committed roundabout vehicle still has ahead of it. Segments it
 * has already driven past are free for others to use.
 */
export function remainingSegments(inDir: Dir, outDir: Dir, progress: number): number {
  const entry = opposite(inDir);
  let n = (entry - outDir + 4) % 4;
  if (n === 0) n = 4;
  const passed = Math.max(0, Math.min(n - 1, Math.floor(progress * n)));
  let mask = 0;
  for (let i = passed; i < n; i++) mask |= 1 << ((entry - i + 4) % 4);
  return mask;
}

/** How long a waiting approach can be passed over before it gets priority (s). */
const PRIORITY_AFTER = 2.5;
/** How long a left turn waits for a gap in oncoming traffic before forcing (s). */
const LEFT_FORCE_AFTER = 5;

/**
 * Reservation-based junction control. Unsignalized junctions serve one
 * approach (or two opposite non-left-turning approaches) at a time, with
 * fairness for whoever waited longest. Signalized junctions defer to their
 * signal, with left turns yielding to oncoming traffic.
 */
export class Junctions {
  private states = new Map<number, JunctionState>();

  get(tile: number): JunctionState {
    let s = this.states.get(tile);
    if (!s) {
      s = newState();
      this.states.set(tile, s);
    }
    return s;
  }

  peek(tile: number): JunctionState | undefined {
    return this.states.get(tile);
  }

  setSignal(tile: number, signal: SignalControl | null): void {
    this.get(tile).signal = signal;
  }

  setRoundabout(tile: number, on: boolean): void {
    this.get(tile).roundabout = on;
  }

  isRoundabout(tile: number): boolean {
    return this.states.get(tile)?.roundabout ?? false;
  }

  entries(): IterableIterator<[number, JunctionState]> {
    return this.states.entries();
  }

  forget(tile: number): void {
    this.states.delete(tile);
  }

  /** Space already promised to vehicles leaving the junction toward outDir. */
  committedLengthToward(tile: number, outDir: Dir): number {
    const s = this.states.get(tile);
    if (!s) return 0;
    let len = 0;
    for (const c of s.committed.values()) if (c.outDir === outDir) len += c.length + 0.1;
    return len;
  }

  /** Decide whether v may enter junction `tile`, travelling inDir → outDir. */
  check(v: Vehicle, tile: number, inDir: Dir, outDir: Dir, now: number): DenyReason {
    const st = this.get(tile);
    const isLeft = outDir === turnLeft(inDir);
    const waited = v.waitStart < 0 ? 0 : now - v.waitStart;

    // Ambulances run red lights and skip the queue, but never drive into crossing traffic.
    const emergency = v.kind === 'ambulance';
    if (st.signal && !emergency) {
      if (!st.signal.allows(inDir, outDir)) return 'signal';
      if (isLeft && waited < LEFT_FORCE_AFTER) {
        for (const c of st.committed.values()) {
          if (c.inDir === opposite(inDir) && c.outDir !== turnLeft(c.inDir)) return 'turn';
        }
      }
      return 'ok';
    }

    if (st.roundabout) {
      const mine = ringSegments(inDir, outDir);
      if (st.committed.size >= RING_CAPACITY) return 'conflict';
      for (const c of st.committed.values()) {
        // Vehicles from the same approach follow each other; they cannot collide.
        if (c.inDir === inDir) continue;
        const onTile = c.v.path[c.v.k] === tile;
        const progress = onTile ? c.v.s / c.v.curve.length : 0;
        if (remainingSegments(c.inDir, c.outDir, progress) & mine) return 'conflict';
      }
      return emergency ? 'ok' : this.fairness(st, v, inDir, now);
    }

    for (const c of st.committed.values()) {
      if (c.inDir === inDir) continue;
      const bothThrough =
        c.inDir === opposite(inDir) && !isLeft && c.outDir !== turnLeft(c.inDir);
      if (!bothThrough) return 'conflict';
    }
    return emergency ? 'ok' : this.fairness(st, v, inDir, now);
  }

  /** If another approach has waited a while longer than us, let it go first. */
  private fairness(st: JunctionState, v: Vehicle, inDir: Dir, now: number): DenyReason {
    const myStart = v.waitStart < 0 ? now : v.waitStart;
    for (let d = 0; d < 4; d++) {
      if (d === inDir) continue;
      const w = st.waiting[d];
      if (w < myStart - 0.05 && now - w > PRIORITY_AFTER) return 'priority';
    }
    return 'ok';
  }

  commit(v: Vehicle, tile: number, inDir: Dir, outDir: Dir): void {
    this.get(tile).committed.set(v.id, { inDir, outDir, length: v.length, v });
    v.committed = tile;
    v.waitStart = -1;
  }

  /** Record that v is waiting at the junction (for fairness next tick). */
  noteWaiting(v: Vehicle, tile: number, inDir: Dir, now: number): void {
    if (v.waitStart < 0) v.waitStart = now;
    const st = this.get(tile);
    if (v.waitStart < st.nextWaiting[inDir]) st.nextWaiting[inDir] = v.waitStart;
  }

  release(v: Vehicle): void {
    if (v.committed < 0) return;
    this.states.get(v.committed)?.committed.delete(v.id);
    v.committed = -1;
  }

  /** Swap per-tick waiting buffers. Call once per simulation step. */
  endTick(): void {
    for (const st of this.states.values()) {
      const t = st.waiting;
      st.waiting = st.nextWaiting;
      st.nextWaiting = t;
      st.nextWaiting.fill(Infinity);
    }
  }
}
