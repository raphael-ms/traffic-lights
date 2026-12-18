import { Dir, Tile } from '../sim/grid';
import { SignalMode, TrafficSignal } from '../sim/signal';
import { StopKind, World } from '../sim/world';

/** Most actions kept for undo. */
export const UNDO_DEPTH = 30;
/**
 * Seconds an action stays undoable. Undo refunds in full, so without a limit
 * it would beat the bulldozer's partial refund on old roads.
 */
export const UNDO_WINDOW = 60;

interface Snapshot {
  roads: Uint8Array;
  avenues: Set<number>;
  oneWay: Map<number, Dir>;
  signals: Map<number, { green: [number, number]; mode: SignalMode }>;
  stops: Map<number, StopKind>;
  roundabouts: Set<number>;
  /** Money spent by the action (negative for a refund), returned on undo. */
  spent: number;
  /** When the action happened, seconds. */
  at: number;
}

/**
 * Undo for build tools. Each action records the network as it was before;
 * undoing puts it back and returns exactly what the action cost (or takes
 * back what it refunded). Buildings that grew since are left alone: a road
 * is never restored onto a tile a building now occupies.
 */
export class UndoStack {
  private stack: Snapshot[] = [];
  private pending: { snap: Snapshot; money: number } | null = null;

  constructor(
    private world: World,
    private now: () => number = () => performance.now() / 1000,
  ) {}

  get size(): number {
    return this.stack.length;
  }

  /** Call before an action. */
  begin(): void {
    const w = this.world;
    const roads = new Uint8Array(w.grid.tiles.length);
    w.grid.tiles.forEach((t, i) => (roads[i] = t === Tile.Road ? 1 : 0));
    const signals = new Map<number, { green: [number, number]; mode: SignalMode }>();
    for (const [i, s] of w.signals) signals.set(i, { green: [...s.green], mode: s.mode });
    this.pending = {
      money: w.money,
      snap: {
        roads,
        avenues: new Set(w.avenues),
        oneWay: new Map(w.grid.oneWay),
        signals,
        stops: new Map(w.stops),
        roundabouts: new Set(w.roundabouts),
        spent: 0,
        at: 0,
      },
    };
  }

  /** Call after the action; keeps the snapshot only if the action changed money (it did something). */
  commit(): boolean {
    const p = this.pending;
    this.pending = null;
    if (!p) return false;
    const spent = p.money - this.world.money;
    if (Math.abs(spent) < 1e-9) return false;
    p.snap.spent = spent;
    p.snap.at = this.now();
    this.stack.push(p.snap);
    if (this.stack.length > UNDO_DEPTH) this.stack.shift();
    return true;
  }

  /** Revert the last action. Returns false when there is nothing (recent enough) to undo. */
  undo(): boolean {
    const t = this.now();
    this.stack = this.stack.filter((x) => t - x.at <= UNDO_WINDOW);
    const s = this.stack.pop();
    if (!s) return false;
    const w = this.world;
    const g = w.grid;
    for (let i = 0; i < g.tiles.length; i++) {
      const was = s.roads[i] === 1;
      const now = g.tiles[i];
      if (was && now === Tile.Empty) g.tiles[i] = Tile.Road;
      else if (!was && now === Tile.Road) g.tiles[i] = Tile.Empty;
    }
    const isRoad = (i: number) => g.tiles[i] === Tile.Road;
    w.avenues.clear();
    for (const i of s.avenues) if (isRoad(i)) w.avenues.add(i);
    g.oneWay.clear();
    for (const [i, d] of s.oneWay) if (isRoad(i)) g.oneWay.set(i, d);
    // Keep live signal objects where they survive, so their timing carries on.
    for (const i of [...w.signals.keys()]) if (!s.signals.has(i)) w.signals.delete(i);
    for (const [i, info] of s.signals) {
      if (!isRoad(i)) continue;
      const live = w.signals.get(i);
      if (live) {
        live.green = [...info.green];
        live.mode = info.mode;
      } else w.signals.set(i, new TrafficSignal(info.green, 0, info.mode));
    }
    w.stops.clear();
    for (const [i, k] of s.stops) if (isRoad(i)) w.stops.set(i, k);
    w.roundabouts.clear();
    for (const i of s.roundabouts) if (isRoad(i)) w.roundabouts.add(i);
    w.earn(s.spent);
    w.networkRestored();
    return true;
  }
}
