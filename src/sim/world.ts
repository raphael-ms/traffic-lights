import { Emitter } from './events';
import { BuildingStore } from './buildings';
import { Grid, Tile } from './grid';
import { Rng } from './rng';
import { TrafficSignal } from './signal';

export const COSTS = {
  road: 10,
  signal: 150,
} as const;

export const REFUND_RATE = 0.5;

export type WorldEvents = {
  roadsChanged: void;
  buildingsChanged: void;
  signalsChanged: void;
  areaChanged: void;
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
    return this.isJunction(x, z) && !this.signals.has(this.grid.idx(x, z));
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
  }

  private afterRoadChange(): void {
    this.pruneSignals();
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

  removeRoads(tiles: { x: number; z: number }[]): number {
    let n = 0;
    for (const t of tiles) {
      if (this.grid.isRoad(t.x, t.z)) {
        this.grid.set(t.x, t.z, Tile.Empty);
        n++;
      }
    }
    if (n > 0) {
      this.earn(Math.floor(n * COSTS.road * REFUND_RATE));
      this.afterRoadChange();
    }
    return n;
  }
}
