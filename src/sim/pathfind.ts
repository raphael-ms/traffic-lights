import { DIRS, DX, DZ, Grid } from './grid';

/** Binary min-heap keyed by priority. */
class Heap {
  private items: number[] = [];
  private prio: number[] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: number, p: number): void {
    const a = this.items;
    const q = this.prio;
    a.push(item);
    q.push(p);
    let i = a.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (q[parent] <= q[i]) break;
      [a[i], a[parent]] = [a[parent], a[i]];
      [q[i], q[parent]] = [q[parent], q[i]];
      i = parent;
    }
  }
  pop(): number {
    const a = this.items;
    const q = this.prio;
    const top = a[0];
    const lastI = a.pop()!;
    const lastP = q.pop()!;
    if (a.length > 0) {
      a[0] = lastI;
      q[0] = lastP;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < a.length && q[l] < q[m]) m = l;
        if (r < a.length && q[r] < q[m]) m = r;
        if (m === i) break;
        [a[i], a[m]] = [a[m], a[i]];
        [q[i], q[m]] = [q[m], q[i]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * A* over road tiles. `extraCost` (optional, per tile index) lets callers
 * steer around congestion. Returns tile indices from start to goal inclusive,
 * or null when unreachable.
 */
export function findPath(grid: Grid, start: number, goal: number, extraCost?: Float32Array): number[] | null {
  if (!grid.isRoad(grid.xOf(start), grid.zOf(start)) || !grid.isRoad(grid.xOf(goal), grid.zOf(goal))) return null;
  if (start === goal) return [start];
  const n = grid.width * grid.height;
  const gScore = new Float32Array(n).fill(Infinity);
  const came = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const gx = grid.xOf(goal);
  const gz = grid.zOf(goal);
  const heap = new Heap();
  gScore[start] = 0;
  heap.push(start, 0);
  while (heap.size > 0) {
    const cur = heap.pop();
    if (cur === goal) break;
    if (closed[cur]) continue;
    closed[cur] = 1;
    const cx = grid.xOf(cur);
    const cz = grid.zOf(cur);
    for (const d of DIRS) {
      const nx = cx + DX[d];
      const nz = cz + DZ[d];
      if (!grid.isRoad(nx, nz)) continue;
      const ni = grid.idx(nx, nz);
      if (closed[ni] || !grid.allowsMove(cur, ni, d)) continue;
      const g = gScore[cur] + 1 + (extraCost ? extraCost[ni] : 0);
      if (g < gScore[ni]) {
        gScore[ni] = g;
        came[ni] = cur;
        heap.push(ni, g + Math.abs(nx - gx) + Math.abs(nz - gz));
      }
    }
  }
  if (came[goal] === -1) return null;
  const path: number[] = [];
  for (let c = goal; c !== -1; c = came[c]) path.push(c);
  return path.reverse();
}

/** Label connected road components; returns component id per tile (-1 = not road). */
export function roadComponents(grid: Grid): Int32Array {
  const comp = new Int32Array(grid.width * grid.height).fill(-1);
  let id = 0;
  const stack: number[] = [];
  for (let i = 0; i < comp.length; i++) {
    if (comp[i] !== -1 || grid.tiles[i] !== 1) continue;
    comp[i] = id;
    stack.push(i);
    while (stack.length) {
      const c = stack.pop()!;
      const cx = grid.xOf(c);
      const cz = grid.zOf(c);
      for (const d of DIRS) {
        const nx = cx + DX[d];
        const nz = cz + DZ[d];
        if (!grid.isRoad(nx, nz)) continue;
        const ni = grid.idx(nx, nz);
        if (comp[ni] !== -1) continue;
        comp[ni] = id;
        stack.push(ni);
      }
    }
    id++;
  }
  return comp;
}
