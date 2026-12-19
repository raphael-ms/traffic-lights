import { DIRS, DX, DZ, Dir, Grid, Tile } from './grid';

export type BuildingKind = 'home' | 'work' | 'shop';

export interface Building {
  id: number;
  kind: BuildingKind;
  x: number;
  z: number;
  /** Density level 1..3; scales residents/jobs and height. */
  level: number;
  /** Direction of the access road from this tile, or -1 when not connected. */
  facing: Dir | -1;
  /** Visual variety seed. */
  variant: number;
}

export const CAPACITY: Record<BuildingKind, number[]> = {
  // index = level
  home: [0, 4, 10, 24],
  work: [0, 6, 16, 36],
  shop: [0, 3, 8, 16],
};

export function capacityOf(b: Building): number {
  return CAPACITY[b.kind][b.level];
}

/** One in this many denser workplaces is a stadium. */
export const STADIUM_EVERY = 25;

/**
 * Some denser workplaces are stadiums: they host matches and concerts. It
 * follows from the building's variant, so saves need no extra field.
 */
export function isStadium(b: Building): boolean {
  return b.kind === 'work' && b.level >= 2 && b.variant % STADIUM_EVERY === 0;
}

/** Holds all buildings and keeps the grid's Building tiles in sync. */
export class BuildingStore {
  private nextId = 1;
  readonly list: Building[] = [];
  private byTile = new Map<number, Building>();

  constructor(private grid: Grid) {}

  at(x: number, z: number): Building | undefined {
    return this.byTile.get(this.grid.idx(x, z));
  }

  add(kind: BuildingKind, x: number, z: number, level = 1, variant = 0): Building | null {
    if (this.grid.get(x, z) !== Tile.Empty) return null;
    const b: Building = { id: this.nextId++, kind, x, z, level, facing: -1, variant };
    this.grid.set(x, z, Tile.Building);
    this.list.push(b);
    this.byTile.set(this.grid.idx(x, z), b);
    this.updateAccess(b);
    return b;
  }

  remove(b: Building): void {
    const i = this.list.indexOf(b);
    if (i >= 0) this.list.splice(i, 1);
    this.byTile.delete(this.grid.idx(b.x, b.z));
    this.grid.set(b.x, b.z, Tile.Empty);
  }

  /** Pick the adjacent road this building uses, keeping the current one if still valid. */
  updateAccess(b: Building): void {
    if (b.facing !== -1 && this.grid.isRoad(b.x + DX[b.facing], b.z + DZ[b.facing])) return;
    b.facing = -1;
    for (const d of DIRS) {
      if (this.grid.isRoad(b.x + DX[d], b.z + DZ[d])) {
        b.facing = d;
        return;
      }
    }
  }

  updateAllAccess(): void {
    for (const b of this.list) this.updateAccess(b);
  }

  /** Road tile coordinates a building's trips start/end at, or null. */
  accessTile(b: Building): { x: number; z: number } | null {
    if (b.facing === -1) return null;
    return { x: b.x + DX[b.facing], z: b.z + DZ[b.facing] };
  }

  totals(): { residents: number; jobs: number; shops: number; disconnected: number } {
    let residents = 0;
    let jobs = 0;
    let shops = 0;
    let disconnected = 0;
    for (const b of this.list) {
      const c = capacityOf(b);
      if (b.kind === 'home') residents += c;
      else if (b.kind === 'work') jobs += c;
      else shops += c;
      if (b.facing === -1) disconnected++;
    }
    return { residents, jobs, shops, disconnected };
  }
}
