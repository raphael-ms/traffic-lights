import { BuildingKind, BuildingStore, CAPACITY } from './buildings';
import { DIRS, DX, DZ, Grid, Tile } from './grid';
import { Rng, valueNoise } from './rng';

/** Zoning preference in [0,1]: high values favour commercial, low residential. */
export function commercialBias(x: number, z: number, seed: number): number {
  return valueNoise(x, z, seed, 9);
}

/** Decide what the city needs next based on residents vs jobs. */
export function nextKind(residents: number, jobs: number, shops: number, rng: Rng): BuildingKind {
  if (residents === 0) return 'home';
  if (shops < residents * 0.25 && rng.chance(0.35)) return 'shop';
  if (jobs < residents * 0.9) return 'work';
  return 'home';
}

/** Empty, unlocked tiles touching a road. */
export function growthCandidates(grid: Grid): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const u = grid.unlocked;
  for (let z = u.minZ; z < u.maxZ; z++) {
    for (let x = u.minX; x < u.maxX; x++) {
      if (grid.get(x, z) !== Tile.Empty) continue;
      for (const d of DIRS) {
        if (grid.isRoad(x + DX[d], z + DZ[d])) {
          out.push({ x, z });
          break;
        }
      }
    }
  }
  return out;
}

/**
 * Grow the city by one step: either place a new building next to a road or
 * densify an existing connected one. Returns true if anything changed.
 */
export function growStep(grid: Grid, store: BuildingStore, rng: Rng, seed: number, maxLevel = 1): boolean {
  const t = store.totals();
  const kind = nextKind(t.residents, t.jobs, t.shops, rng);
  const candidates = growthCandidates(grid);

  // Sometimes densify instead of sprawling (or when out of space).
  const canDensify = maxLevel > 1;
  if (canDensify && (candidates.length === 0 || rng.chance(0.25))) {
    const pool = store.list.filter((b) => b.kind === kind && b.facing !== -1 && b.level < maxLevel);
    if (pool.length > 0) {
      const b = rng.pick(pool);
      b.level++;
      return true;
    }
  }
  if (candidates.length === 0) return false;

  // Score a handful of random candidates by zoning fit and pick the best.
  let best = candidates[0];
  let bestScore = -Infinity;
  for (let i = 0; i < Math.min(12, candidates.length); i++) {
    const c = rng.pick(candidates);
    const bias = commercialBias(c.x, c.z, seed);
    const fit = kind === 'home' ? 1 - bias : bias;
    const score = fit + rng.next() * 0.3;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return store.add(kind, best.x, best.z, 1, rng.int(1000)) !== null;
}

export { CAPACITY };
