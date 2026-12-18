import { DX, DZ, Dir, opposite, turnRight } from './grid';

/** Distance from road center to lane center (right-hand traffic). */
export const LANE_OFFSET = 0.22;

export interface Vec2 {
  x: number;
  z: number;
}

/**
 * Local lane curve through one tile, in tile-relative coords (tile center at
 * origin). Quadratic Bezier from the entry edge to the exit edge.
 */
export interface LaneCurve {
  p0: Vec2;
  p1: Vec2;
  p2: Vec2;
  length: number;
}

function rightOf(d: Dir): Vec2 {
  const r = turnRight(d);
  return { x: DX[r], z: DZ[r] };
}

function buildCurve(inDir: Dir, outDir: Dir): LaneCurve {
  const hi = { x: DX[inDir], z: DZ[inDir] };
  const ho = { x: DX[outDir], z: DZ[outDir] };
  const ri = rightOf(inDir);
  const ro = rightOf(outDir);
  const o = LANE_OFFSET;
  const p0 = { x: -hi.x * 0.5 + ri.x * o, z: -hi.z * 0.5 + ri.z * o };
  const p2 = { x: ho.x * 0.5 + ro.x * o, z: ho.z * 0.5 + ro.z * o };
  let p1: Vec2;
  if (inDir === outDir) {
    p1 = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
  } else if (outDir === opposite(inDir)) {
    // U-turn: bulge forward past the tile center.
    p1 = { x: hi.x * 0.55, z: hi.z * 0.55 };
  } else {
    p1 = { x: (ri.x + ro.x) * o, z: (ri.z + ro.z) * o };
  }
  const curve = { p0, p1, p2, length: 0 };
  curve.length = measure(curve);
  return curve;
}

function bezier(c: LaneCurve, t: number, out: Vec2): Vec2 {
  const u = 1 - t;
  out.x = u * u * c.p0.x + 2 * u * t * c.p1.x + t * t * c.p2.x;
  out.z = u * u * c.p0.z + 2 * u * t * c.p1.z + t * t * c.p2.z;
  return out;
}

function measure(c: LaneCurve): number {
  let len = 0;
  const a = { x: 0, z: 0 };
  const b = { x: 0, z: 0 };
  bezier(c, 0, a);
  for (let i = 1; i <= 24; i++) {
    bezier(c, i / 24, b);
    len += Math.hypot(b.x - a.x, b.z - a.z);
    a.x = b.x;
    a.z = b.z;
  }
  return len;
}

const CACHE: LaneCurve[] = [];
for (let i = 0; i < 4; i++) for (let o = 0; o < 4; o++) CACHE[i * 4 + o] = buildCurve(i as Dir, o as Dir);

export function laneCurve(inDir: Dir, outDir: Dir): LaneCurve {
  return CACHE[inDir * 4 + outDir];
}

/**
 * Point and heading at arc distance s along a curve. Uses t ≈ s/length,
 * which is close enough for these short, gentle curves.
 */
export function sampleCurve(c: LaneCurve, s: number, pos: Vec2): number {
  const t = Math.max(0, Math.min(1, s / c.length));
  bezier(c, t, pos);
  const u = 1 - t;
  const dx = 2 * u * (c.p1.x - c.p0.x) + 2 * t * (c.p2.x - c.p1.x);
  const dz = 2 * u * (c.p1.z - c.p0.z) + 2 * t * (c.p2.z - c.p1.z);
  return Math.atan2(dx, dz);
}

/** Direction from tile a to adjacent tile b. */
export function dirBetween(ax: number, az: number, bx: number, bz: number): Dir {
  if (bz < az) return 0;
  if (bx > ax) return 1;
  if (bz > az) return 2;
  return 3;
}
