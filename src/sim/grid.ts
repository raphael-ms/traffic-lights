export enum Tile {
  Empty = 0,
  Road = 1,
  Building = 2,
  Water = 3,
}

export type Dir = 0 | 1 | 2 | 3; // N, E, S, W
export const N: Dir = 0;
export const E: Dir = 1;
export const S: Dir = 2;
export const W: Dir = 3;
export const DIRS: readonly Dir[] = [N, E, S, W];
/** Grid offsets per direction. North is -z (row decreasing). */
export const DX = [0, 1, 0, -1] as const;
export const DZ = [-1, 0, 1, 0] as const;

export function opposite(d: Dir): Dir {
  return ((d + 2) % 4) as Dir;
}

export function turnRight(d: Dir): Dir {
  return ((d + 1) % 4) as Dir;
}

export function turnLeft(d: Dir): Dir {
  return ((d + 3) % 4) as Dir;
}

/** Fixed-size tile grid. Only tiles inside `unlocked` bounds are buildable. */
export class Grid {
  readonly width: number;
  readonly height: number;
  readonly tiles: Uint8Array;
  /** Buildable area, grows as the city grows. Inclusive min, exclusive max. */
  unlocked = { minX: 0, minZ: 0, maxX: 0, maxZ: 0 };
  /** One-way road tiles and the only direction traffic may travel on them. */
  readonly oneWay = new Map<number, Dir>();

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.tiles = new Uint8Array(width * height);
    this.unlocked = { minX: 0, minZ: 0, maxX: width, maxZ: height };
  }

  idx(x: number, z: number): number {
    return z * this.width + x;
  }

  xOf(i: number): number {
    return i % this.width;
  }

  zOf(i: number): number {
    return Math.floor(i / this.width);
  }

  inBounds(x: number, z: number): boolean {
    return x >= 0 && z >= 0 && x < this.width && z < this.height;
  }

  isUnlocked(x: number, z: number): boolean {
    const u = this.unlocked;
    return x >= u.minX && z >= u.minZ && x < u.maxX && z < u.maxZ;
  }

  /** Unlock a centered square of the given size. */
  unlockCentered(size: number): void {
    const s = Math.min(size, this.width, this.height);
    const minX = Math.floor((this.width - s) / 2);
    const minZ = Math.floor((this.height - s) / 2);
    this.unlocked = { minX, minZ, maxX: minX + s, maxZ: minZ + s };
  }

  get(x: number, z: number): Tile {
    if (!this.inBounds(x, z)) return Tile.Empty;
    return this.tiles[this.idx(x, z)] as Tile;
  }

  set(x: number, z: number, t: Tile): void {
    if (!this.inBounds(x, z)) return;
    this.tiles[this.idx(x, z)] = t;
  }

  /** Whether a vehicle may move from tile a to its neighbour b, travelling in direction d. */
  allowsMove(a: number, b: number, d: Dir): boolean {
    if (this.oneWay.size === 0) return true;
    const oa = this.oneWay.get(a);
    if (oa !== undefined && oa !== d) return false;
    const ob = this.oneWay.get(b);
    return ob === undefined || ob === d;
  }

  isRoad(x: number, z: number): boolean {
    return this.inBounds(x, z) && this.tiles[this.idx(x, z)] === Tile.Road;
  }

  /** Bitmask of road neighbors: bit d set when neighbor in direction d is road. */
  roadMask(x: number, z: number): number {
    let m = 0;
    for (const d of DIRS) if (this.isRoad(x + DX[d], z + DZ[d])) m |= 1 << d;
    return m;
  }

  roadNeighborCount(x: number, z: number): number {
    const m = this.roadMask(x, z);
    return (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + ((m >> 3) & 1);
  }
}

/** World-space helpers. One tile = 1 world unit, grid centered on origin. */
export function tileCenter(grid: Grid, x: number, z: number): { x: number; z: number } {
  return { x: x - grid.width / 2 + 0.5, z: z - grid.height / 2 + 0.5 };
}

export function worldToTile(grid: Grid, wx: number, wz: number): { x: number; z: number } {
  return { x: Math.floor(wx + grid.width / 2), z: Math.floor(wz + grid.height / 2) };
}
