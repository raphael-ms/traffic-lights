import { Emitter } from './events';
import { Grid, Tile } from './grid';

export const COSTS = {
  road: 10,
} as const;

export const REFUND_RATE = 0.5;

export type WorldEvents = {
  roadsChanged: void;
  moneyChanged: number;
  message: { text: string; kind: 'info' | 'warn' | 'good' };
};

/** Authoritative game state shared by simulation, tools and rendering. */
export class World {
  readonly grid: Grid;
  readonly events = new Emitter<WorldEvents>();
  money: number;

  constructor(size: number, startArea: number, money = 2000) {
    this.grid = new Grid(size, size);
    this.grid.unlockCentered(startArea);
    this.money = money;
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
    this.events.emit('roadsChanged', undefined);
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
      this.events.emit('roadsChanged', undefined);
    }
    return n;
  }
}
