import { Emitter } from './events';
import { BuildingStore } from './buildings';
import { Grid, Tile } from './grid';
import { Rng } from './rng';
import { TrafficSignal } from './signal';

export const COSTS = {
  road: 10,
  /** Extra cost to upgrade one road tile to an avenue. */
  avenue: 30,
  signal: 150,
  bus: 120,
  taxi: 200,
  rideshare: 250,
  roundabout: 300,
} as const;

export const REFUND_RATE = 0.5;

export type StopKind = 'bus' | 'taxi' | 'rideshare';

export const STOP_LABEL: Record<StopKind, string> = { bus: 'Bus stop', taxi: 'Taxi stand', rideshare: 'Ride-hail zone' };

export type WorldEvents = {
  roadsChanged: void;
  buildingsChanged: void;
  signalsChanged: void;
  areaChanged: void;
  stopsChanged: void;
  roundaboutsChanged: void;
  moneyChanged: number;
  message: { text: string; kind: 'info' | 'warn' | 'good' };
};

/** Authoritative game state shared by simulation, tools and rendering. */
export class World {
  readonly grid: Grid;
  readonly events = new Emitter<WorldEvents>();
  readonly buildings: BuildingStore;
  readonly seed: number;
  readonly rng: Rng;
  readonly signals = new Map<number, TrafficSignal>();
  /** Transit stops on road tiles, in placement order. */
  readonly stops = new Map<number, StopKind>();
  readonly roundabouts = new Set<number>();
  /** Road tiles upgraded to avenues (two lanes each way). */
  readonly avenues = new Set<number>();
  money: number;

  constructor(size: number, startArea: number, money = 2000, seed = 12345) {
    this.grid = new Grid(size, size);
    this.grid.unlockCentered(startArea);
    this.buildings = new BuildingStore(this.grid);
    this.money = money;
    this.seed = seed;
    this.rng = new Rng(seed);
  }

  isJunction(x: number, z: number): boolean {
    return this.grid.isRoad(x, z) && this.grid.roadNeighborCount(x, z) >= 3;
  }

  canPlaceSignal(x: number, z: number): boolean {
    const i = this.grid.idx(x, z);
    return this.isJunction(x, z) && !this.signals.has(i) && !this.roundabouts.has(i);
  }

  canPlaceRoundabout(x: number, z: number): boolean {
    return this.isJunction(x, z) && !this.roundabouts.has(this.grid.idx(x, z));
  }

  /** Turn a junction into a roundabout, replacing (and refunding) any lights. */
  placeRoundabout(x: number, z: number): boolean {
    if (!this.canPlaceRoundabout(x, z)) {
      this.events.emit('message', { text: 'Roundabouts go on junctions (3+ roads)', kind: 'warn' });
      return false;
    }
    if (!this.spend(COSTS.roundabout)) {
      this.events.emit('message', { text: `Not enough money ($${COSTS.roundabout} needed)`, kind: 'warn' });
      return false;
    }
    const i = this.grid.idx(x, z);
    if (this.signals.has(i)) this.removeSignal(x, z);
    this.roundabouts.add(i);
    this.events.emit('roundaboutsChanged', undefined);
    return true;
  }

  removeRoundabout(x: number, z: number): boolean {
    if (!this.roundabouts.delete(this.grid.idx(x, z))) return false;
    this.earn(Math.floor(COSTS.roundabout * REFUND_RATE));
    this.events.emit('roundaboutsChanged', undefined);
    return true;
  }

  placeSignal(x: number, z: number): boolean {
    if (!this.canPlaceSignal(x, z)) {
      this.events.emit('message', { text: 'Traffic lights go on junctions (3+ roads)', kind: 'warn' });
      return false;
    }
    if (!this.spend(COSTS.signal)) {
      this.events.emit('message', { text: `Not enough money ($${COSTS.signal} needed)`, kind: 'warn' });
      return false;
    }
    this.signals.set(this.grid.idx(x, z), new TrafficSignal());
    this.events.emit('signalsChanged', undefined);
    return true;
  }

  removeSignal(x: number, z: number): boolean {
    if (!this.signals.delete(this.grid.idx(x, z))) return false;
    this.earn(Math.floor(COSTS.signal * REFUND_RATE));
    this.events.emit('signalsChanged', undefined);
    return true;
  }

  canPlaceStop(x: number, z: number): boolean {
    const g = this.grid;
    return g.isRoad(x, z) && g.roadNeighborCount(x, z) <= 2 && !this.stops.has(g.idx(x, z));
  }

  placeStop(x: number, z: number, kind: StopKind): boolean {
    if (!this.canPlaceStop(x, z)) {
      this.events.emit('message', { text: `${STOP_LABEL[kind]}s go on plain road tiles, not junctions`, kind: 'warn' });
      return false;
    }
    if (!this.spend(COSTS[kind])) {
      this.events.emit('message', { text: `Not enough money ($${COSTS[kind]} needed)`, kind: 'warn' });
      return false;
    }
    this.stops.set(this.grid.idx(x, z), kind);
    this.events.emit('stopsChanged', undefined);
    return true;
  }

  removeStop(x: number, z: number): boolean {
    const idx = this.grid.idx(x, z);
    const kind = this.stops.get(idx);
    if (!kind) return false;
    this.stops.delete(idx);
    this.earn(Math.floor(COSTS[kind] * REFUND_RATE));
    this.events.emit('stopsChanged', undefined);
    return true;
  }

  /** Drop stops that are no longer on a plain road tile. */
  private pruneStops(): void {
    let changed = false;
    for (const idx of [...this.stops.keys()]) {
      const x = this.grid.xOf(idx);
      const z = this.grid.zOf(idx);
      if (!this.grid.isRoad(x, z) || this.grid.roadNeighborCount(x, z) > 2) {
        this.stops.delete(idx);
        changed = true;
      }
    }
    if (changed) this.events.emit('stopsChanged', undefined);
  }

  /** Drop signals whose tile is no longer a junction. */
  private pruneSignals(): void {
    let changed = false;
    for (const idx of [...this.signals.keys()]) {
      if (!this.isJunction(this.grid.xOf(idx), this.grid.zOf(idx))) {
        this.signals.delete(idx);
        changed = true;
      }
    }
    if (changed) this.events.emit('signalsChanged', undefined);
    let ringChanged = false;
    for (const idx of [...this.roundabouts]) {
      if (!this.isJunction(this.grid.xOf(idx), this.grid.zOf(idx))) {
        this.roundabouts.delete(idx);
        ringChanged = true;
      }
    }
    if (ringChanged) this.events.emit('roundaboutsChanged', undefined);
  }

  private afterRoadChange(): void {
    this.pruneSignals();
    this.pruneStops();
    this.buildings.updateAllAccess();
    this.events.emit('roadsChanged', undefined);
    this.events.emit('buildingsChanged', undefined);
  }

  canAfford(cost: number): boolean {
    return this.money >= cost;
  }

  spend(cost: number): boolean {
    if (cost > this.money) return false;
    this.money -= cost;
    this.events.emit('moneyChanged', this.money);
    return true;
  }

  earn(amount: number): void {
    this.money += amount;
    this.events.emit('moneyChanged', this.money);
  }

  canBuildRoad(x: number, z: number): boolean {
    return this.grid.isUnlocked(x, z) && this.grid.get(x, z) === Tile.Empty;
  }

  /** Place roads on the given tiles, skipping existing roads. Returns tiles built. */
  buildRoads(tiles: { x: number; z: number }[]): number {
    const todo = tiles.filter((t) => this.canBuildRoad(t.x, t.z));
    if (todo.length === 0) return 0;
    const cost = todo.length * COSTS.road;
    if (!this.spend(cost)) {
      this.events.emit('message', { text: `Not enough money ($${cost} needed)`, kind: 'warn' });
      return 0;
    }
    for (const t of todo) this.grid.set(t.x, t.z, Tile.Road);
    this.afterRoadChange();
    return todo.length;
  }

  /** Tiles an avenue drag would build or upgrade, and its total cost. */
  avenuePlan(tiles: { x: number; z: number }[]): { todo: { x: number; z: number }[]; cost: number } {
    const todo: { x: number; z: number }[] = [];
    let cost = 0;
    for (const t of tiles) {
      const idx = this.grid.idx(t.x, t.z);
      if (this.avenues.has(idx)) continue;
      if (this.grid.isRoad(t.x, t.z)) cost += COSTS.avenue;
      else if (this.canBuildRoad(t.x, t.z)) cost += COSTS.road + COSTS.avenue;
      else continue;
      todo.push(t);
    }
    return { todo, cost };
  }

  /** Build avenues along tiles: new road where empty, upgrades where road exists. */
  buildAvenues(tiles: { x: number; z: number }[]): number {
    const { todo, cost } = this.avenuePlan(tiles);
    if (todo.length === 0) return 0;
    if (!this.spend(cost)) {
      this.events.emit('message', { text: `Not enough money ($${cost} needed)`, kind: 'warn' });
      return 0;
    }
    for (const t of todo) {
      this.grid.set(t.x, t.z, Tile.Road);
      this.avenues.add(this.grid.idx(t.x, t.z));
    }
    this.afterRoadChange();
    return todo.length;
  }

  removeRoads(tiles: { x: number; z: number }[]): number {
    let n = 0;
    let refund = 0;
    for (const t of tiles) {
      if (this.grid.isRoad(t.x, t.z)) {
        this.grid.set(t.x, t.z, Tile.Empty);
        const idx = this.grid.idx(t.x, t.z);
        refund += COSTS.road + (this.avenues.delete(idx) ? COSTS.avenue : 0);
        n++;
      }
    }
    if (n > 0) {
      this.earn(Math.floor(refund * REFUND_RATE));
      this.afterRoadChange();
    }
    return n;
  }
}
