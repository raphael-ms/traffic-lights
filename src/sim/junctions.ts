import { Dir, opposite, turnLeft } from './grid';
import { Vehicle } from './vehicle';

/** Optional signal controller attached to a junction. */
export interface SignalControl {
  /** May a vehicle arriving from inDir (travel direction) start crossing now? */
  allows(inDir: Dir, outDir: Dir): boolean;
}

export interface JunctionState {
  /** Vehicles holding a reservation, with their travel directions. */
  committed: Map<number, { inDir: Dir; outDir: Dir; length: number }>;
  /** Oldest wait start per approach direction, from the previous tick. */
  waiting: Float64Array;
  nextWaiting: Float64Array;
  signal: SignalControl | null;
}

export type DenyReason = 'ok' | 'signal' | 'conflict' | 'turn' | 'priority';

function newState(): JunctionState {
  return {
    committed: new Map(),
    waiting: new Float64Array(4).fill(Infinity),
    nextWaiting: new Float64Array(4).fill(Infinity),
    signal: null,
  };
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

    if (st.signal) {
      if (!st.signal.allows(inDir, outDir)) return 'signal';
      if (isLeft && waited < LEFT_FORCE_AFTER) {
        for (const c of st.committed.values()) {
          if (c.inDir === opposite(inDir) && c.outDir !== turnLeft(c.inDir)) return 'turn';
        }
      }
      return 'ok';
    }

    for (const c of st.committed.values()) {
      if (c.inDir === inDir) continue;
      const bothThrough =
        c.inDir === opposite(inDir) && !isLeft && c.outDir !== turnLeft(c.inDir);
      if (!bothThrough) return 'conflict';
    }
    // Fairness: if another approach has waited a while longer than us, let it go first.
    const myStart = v.waitStart < 0 ? now : v.waitStart;
    for (let d = 0; d < 4; d++) {
      if (d === inDir) continue;
      const w = st.waiting[d];
      if (w < myStart - 0.05 && now - w > PRIORITY_AFTER) return 'priority';
    }
    return 'ok';
  }

  commit(v: Vehicle, tile: number, inDir: Dir, outDir: Dir): void {
    this.get(tile).committed.set(v.id, { inDir, outDir, length: v.length });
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
