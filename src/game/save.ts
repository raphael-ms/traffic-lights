import { BuildingKind } from '../sim/buildings';
import { Dir, Tile } from '../sim/grid';
import { SignalMode, TrafficSignal } from '../sim/signal';
import { StopKind } from '../sim/world';
import { Game } from './game';

export const SAVE_KEY = 'traffic-lights-save-v1';
export const SAVE_VERSION = 1;

export interface SaveData {
  v: number;
  size: number;
  money: number;
  seed: number;
  rng: number;
  /** Road tile indices, run-length encoded as [start, length] pairs. */
  roads: number[];
  buildings: [BuildingKind, number, number, number, number][];
  signals: [number, number, number, number, SignalMode?][];
  stops: [number, StopKind][];
  roundabouts?: number[];
  avenues?: number[];
  stage: number;
  flow: number;
  savedAt: number;
  clock?: number;
  achievements?: string[];
  oneWays?: [number, number][];
  sandbox?: boolean;
  /** Campaign run id for the leaderboard. */
  runId?: string;
  /** Sim seconds at which each stage was reached. */
  stageTimes?: number[];
  /** Emergency response record: [calls, on time, late, total response seconds]. */
  emergencies?: [number, number, number, number];
}

export function serialize(game: Game): SaveData {
  const w = game.world;
  const roads: number[] = [];
  const tiles = w.grid.tiles;
  for (let i = 0; i < tiles.length; i++) {
    if (tiles[i] !== Tile.Road) continue;
    const n = roads.length;
    if (n >= 2 && roads[n - 2] + roads[n - 1] === i) roads[n - 1]++;
    else roads.push(i, 1);
  }
  return {
    v: SAVE_VERSION,
    size: w.grid.width,
    money: Math.round(w.money * 100) / 100,
    seed: w.seed,
    rng: w.rng.state,
    roads,
    buildings: w.buildings.list.map((b) => [b.kind, b.x, b.z, b.level, b.variant]),
    signals: [...w.signals].map(([idx, s]) => [idx, s.green[0], s.green[1], Math.round(s.position * 100) / 100, s.mode]),
    stops: [...w.stops],
    roundabouts: [...w.roundabouts],
    avenues: [...w.avenues],
    stage: game.progression.stageIndex,
    flow: game.trips.stats.flow,
    savedAt: Date.now(),
    clock: game.clock.elapsed,
    achievements: [...game.achievements.earned],
    oneWays: [...w.grid.oneWay],
    sandbox: game.progression.sandbox || undefined,
    runId: game.run.id,
    stageTimes: [...game.run.stageTimes],
    emergencies: [
      game.emergencies.stats.calls,
      game.emergencies.stats.onTime,
      game.emergencies.stats.late,
      Math.round(game.emergencies.stats.totalResponse),
    ],
  };
}

export function isValidSave(d: unknown): d is SaveData {
  if (!d || typeof d !== 'object') return false;
  const s = d as SaveData;
  return s.v === SAVE_VERSION && Array.isArray(s.roads) && Array.isArray(s.buildings) && typeof s.money === 'number';
}

/** Load a save into a freshly created game on an empty world of the same size. */
export function restore(game: Game, d: SaveData): boolean {
  const w = game.world;
  if (d.size !== w.grid.width) return false;
  for (let p = 0; p < d.roads.length; p += 2) {
    for (let i = d.roads[p]; i < d.roads[p] + d.roads[p + 1]; i++) w.grid.tiles[i] = Tile.Road;
  }
  for (const [kind, x, z, level, variant] of d.buildings) w.buildings.add(kind, x, z, level, variant);
  w.buildings.updateAllAccess();
  for (const [idx, g0, g1, offset, mode] of d.signals) w.signals.set(idx, new TrafficSignal([g0, g1], offset, mode ?? 'fixed'));
  for (const [idx, kind] of d.stops) w.stops.set(idx, kind);
  for (const idx of d.roundabouts ?? []) w.roundabouts.add(idx);
  for (const idx of d.avenues ?? []) w.avenues.add(idx);
  for (const [idx, dir] of d.oneWays ?? []) if (dir >= 0 && dir < 4) w.grid.oneWay.set(idx, dir as Dir);
  w.money = d.money;
  w.rng.state = d.rng;
  game.trips.stats.flow = d.flow;
  game.clock.elapsed = d.clock ?? 0;
  game.progression.sandbox = !!d.sandbox;
  game.progression.setStage(d.stage);
  if (Array.isArray(d.emergencies) && d.emergencies.length === 4 && d.emergencies.every((n) => Number.isFinite(n) && n >= 0)) {
    const [calls, onTime, late, totalResponse] = d.emergencies;
    Object.assign(game.emergencies.stats, { calls, onTime, late, totalResponse });
  }
  game.achievements.restore(d.achievements);
  game.run.restore(d.runId, d.stageTimes, game.progression.stageIndex, game.clock.elapsed);
  w.events.emit('roadsChanged', undefined);
  w.events.emit('buildingsChanged', undefined);
  w.events.emit('signalsChanged', undefined);
  w.events.emit('stopsChanged', undefined);
  w.events.emit('roundaboutsChanged', undefined);
  w.events.emit('moneyChanged', w.money);
  return true;
}

/** localStorage wrapper that tolerates private mode and quota errors. */
export const storage = {
  load(): SaveData | null {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      return isValidSave(d) ? d : null;
    } catch {
      return null;
    }
  },
  save(d: SaveData): boolean {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(d));
      return true;
    } catch {
      return false;
    }
  },
  clear(): void {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      /* ignore */
    }
  },
};
