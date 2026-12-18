export interface TileXZ {
  x: number;
  z: number;
}

/**
 * L-shaped tile path from a to b: walks along the longer axis first, then
 * the shorter one. Inclusive of both ends.
 */
export function lPath(a: TileXZ, b: TileXZ): TileXZ[] {
  const out: TileXZ[] = [];
  const dx = Math.sign(b.x - a.x);
  const dz = Math.sign(b.z - a.z);
  const xFirst = Math.abs(b.x - a.x) >= Math.abs(b.z - a.z);
  let x = a.x;
  let z = a.z;
  out.push({ x, z });
  if (xFirst) {
    while (x !== b.x) out.push({ x: (x += dx), z });
    while (z !== b.z) out.push({ x, z: (z += dz) });
  } else {
    while (z !== b.z) out.push({ x, z: (z += dz) });
    while (x !== b.x) out.push({ x: (x += dx), z });
  }
  return out;
}

/** All tiles in the rectangle spanned by a and b. */
export function rectTiles(a: TileXZ, b: TileXZ): TileXZ[] {
  const out: TileXZ[] = [];
  for (let z = Math.min(a.z, b.z); z <= Math.max(a.z, b.z); z++)
    for (let x = Math.min(a.x, b.x); x <= Math.max(a.x, b.x); x++) out.push({ x, z });
  return out;
}
