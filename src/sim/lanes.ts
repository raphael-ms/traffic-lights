import { DX, DZ, Dir, opposite, turnRight } from './grid';

/** Distance from road center to lane center (right-hand traffic). */
export const LANE_OFFSET = 0.22;

/**
 * Lane positions, as indices into LANE_OFFSETS: 0 = the single lane of a
 * normal road, 1 = outer (kerb) lane of an avenue, 2 = inner avenue lane.
 */
export type LanePos = 0 | 1 | 2;
export const LANE_OFFSETS = [LANE_OFFSET, 0.36, 0.13] as const;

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
  /** When set, the curve is this polyline instead of the Bezier. */
  pts?: Vec2[];
  /** Cumulative arc length at each polyline point. */
  cum?: number[];
}

function rightOf(d: Dir): Vec2 {
  const r = turnRight(d);
  return { x: DX[r], z: DZ[r] };
}

function buildCurve(inDir: Dir, outDir: Dir, oi: number, oo: number): LaneCurve {
  const hi = { x: DX[inDir], z: DZ[inDir] };
  const ho = { x: DX[outDir], z: DZ[outDir] };
  const ri = rightOf(inDir);
  const ro = rightOf(outDir);
  const p0 = { x: -hi.x * 0.5 + ri.x * oi, z: -hi.z * 0.5 + ri.z * oi };
  const p2 = { x: ho.x * 0.5 + ro.x * oo, z: ho.z * 0.5 + ro.z * oo };
  let p1: Vec2;
  if (inDir === outDir) {
    p1 = { x: (p0.x + p2.x) / 2, z: (p0.z + p2.z) / 2 };
  } else if (outDir === opposite(inDir)) {
    // U-turn: bulge forward past the tile center.
    p1 = { x: hi.x * 0.55, z: hi.z * 0.55 };
  } else {
    // Corner where the entry lane line meets the exit lane line.
    p1 = { x: ri.x * oo + ro.x * oi, z: ri.z * oo + ro.z * oi };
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
const key = (i: Dir, o: Dir, li: LanePos, lo: LanePos) => ((i * 4 + o) * 3 + li) * 3 + lo;
for (let i = 0; i < 4; i++)
  for (let o = 0; o < 4; o++)
    for (let li = 0; li < 3; li++)
      for (let lo = 0; lo < 3; lo++)
        CACHE[key(i as Dir, o as Dir, li as LanePos, lo as LanePos)] = buildCurve(i as Dir, o as Dir, LANE_OFFSETS[li], LANE_OFFSETS[lo]);

/** Lane curve through a tile, entering in lane `li` and leaving in lane `lo`. */
export function laneCurve(inDir: Dir, outDir: Dir, li: LanePos = 0, lo: LanePos = 0): LaneCurve {
  return CACHE[key(inDir, outDir, li, lo)];
}

/**
 * Point and heading at arc distance s along a curve. Uses t ≈ s/length,
 * which is close enough for these short, gentle curves.
 */
export function sampleCurve(c: LaneCurve, s: number, pos: Vec2): number {
  if (c.pts && c.cum) return samplePolyline(c.pts, c.cum, s, pos);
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

function samplePolyline(pts: Vec2[], cum: number[], s: number, pos: Vec2): number {
  const last = pts.length - 1;
  let i = 1;
  while (i < last && cum[i] < s) i++;
  const a = pts[i - 1];
  const b = pts[i];
  const seg = cum[i] - cum[i - 1] || 1;
  const t = Math.max(0, Math.min(1, (s - cum[i - 1]) / seg));
  pos.x = a.x + (b.x - a.x) * t;
  pos.z = a.z + (b.z - a.z) * t;
  return Math.atan2(b.x - a.x, b.z - a.z);
}

/** Radius of the circulating lane on a roundabout tile. */
export const RING_RADIUS = 0.31;

function buildRoundaboutCurve(inDir: Dir, outDir: Dir, li: LanePos, lo: LanePos): LaneCurve {
  const base = laneCurve(inDir, outDir, li, lo);
  const p0 = base.p0;
  const p2 = base.p2;
  const thIn = Math.atan2(p0.z, p0.x);
  const thOut = Math.atan2(p2.z, p2.x);
  // Counter-clockwise on the map (north up) means decreasing atan2(z, x).
  let delta = thIn - thOut;
  while (delta <= 0.05) delta += Math.PI * 2;
  const ease = Math.min(0.28, delta * 0.3);
  const start = thIn - ease;
  const sweep = delta - 2 * ease;
  const pts: Vec2[] = [{ x: p0.x, z: p0.z }];
  const steps = Math.max(2, Math.ceil(sweep / 0.25));
  for (let i = 0; i <= steps; i++) {
    const th = start - (sweep * i) / steps;
    pts.push({ x: Math.cos(th) * RING_RADIUS, z: Math.sin(th) * RING_RADIUS });
  }
  pts.push({ x: p2.x, z: p2.z });
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  return { p0, p1: base.p1, p2, length: cum[cum.length - 1], pts, cum };
}

const RING_CACHE: LaneCurve[] = [];
for (let i = 0; i < 4; i++)
  for (let o = 0; o < 4; o++)
    for (let li = 0; li < 3; li++)
      for (let lo = 0; lo < 3; lo++)
        RING_CACHE[key(i as Dir, o as Dir, li as LanePos, lo as LanePos)] = buildRoundaboutCurve(i as Dir, o as Dir, li as LanePos, lo as LanePos);

export function roundaboutCurve(inDir: Dir, outDir: Dir, li: LanePos = 0, lo: LanePos = 0): LaneCurve {
  return RING_CACHE[key(inDir, outDir, li, lo)];
}
