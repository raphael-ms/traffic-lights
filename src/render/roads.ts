import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIRS, DX, DZ, Grid, tileCenter } from '../sim/grid';

const ROAD_Y = 0.02;

function box(list: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number) {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  list.push(g);
}

/** Renders all road tiles as a few merged meshes, rebuilt when roads change. */
export class RoadView {
  readonly group = new THREE.Group();
  private meshes: THREE.Mesh[] = [];
  private materials = {
    asphalt: new THREE.MeshPhongMaterial({ color: 0x50545c, specular: 0x0a0a0a, shininess: 6 }),
    curb: new THREE.MeshLambertMaterial({ color: 0xd9d6cf }),
    // Lit (not basic) so markings dim at night instead of glaring; a touch of
    // emissive keeps them readable in the dark like reflective paint.
    yellow: new THREE.MeshLambertMaterial({ color: 0xf2c94c, emissive: 0x2a2208 }),
    white: new THREE.MeshLambertMaterial({ color: 0xf4f4f4, emissive: 0x222222 }),
  };

  constructor(
    private grid: Grid,
    private avenues: Set<number> = new Set(),
  ) {}

  /** Rain darkens the asphalt and gives it a wet sheen; 0 dry, 1 soaked. */
  setWet(w: number): void {
    const m = this.materials.asphalt;
    m.color.setHex(0x50545c).multiplyScalar(1 - 0.28 * w);
    m.specular.setScalar(0.04 + 0.4 * w);
    m.shininess = 6 + 70 * w;
  }

  rebuild(): void {
    for (const m of this.meshes) {
      this.group.remove(m);
      m.geometry.dispose();
    }
    this.meshes = [];
    const parts: Record<keyof typeof this.materials, THREE.BufferGeometry[]> = {
      asphalt: [],
      curb: [],
      yellow: [],
      white: [],
    };
    const g = this.grid;
    for (let z = 0; z < g.height; z++) {
      for (let x = 0; x < g.width; x++) {
        if (!g.isRoad(x, z)) continue;
        const c = tileCenter(g, x, z);
        const mask = g.roadMask(x, z);
        const n = g.roadNeighborCount(x, z);
        box(parts.asphalt, 1, ROAD_Y, 1, c.x, ROAD_Y / 2, c.z);
        // Curbs on unconnected edges, plus corner posts.
        for (const d of DIRS) {
          if (mask & (1 << d)) continue;
          const horizontal = DZ[d] !== 0;
          box(parts.curb, horizontal ? 1 : 0.1, 0.05, horizontal ? 0.1 : 1, c.x + DX[d] * 0.45, 0.025, c.z + DZ[d] * 0.45);
        }
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(parts.curb, 0.1, 0.05, 0.1, c.x + sx * 0.45, 0.025, c.z + sz * 0.45);

        const avenue = this.avenues.has(g.idx(x, z));
        if (n <= 2 && avenue) {
          // Double yellow centre line and dashed white lane dividers.
          for (const d of DIRS) {
            if (!(mask & (1 << d))) continue;
            const along = DZ[d] !== 0;
            const px = along ? 1 : 0;
            const pz = along ? 0 : 1;
            const mx = c.x + DX[d] * 0.25;
            const mz = c.z + DZ[d] * 0.25;
            for (const off of [-0.025, 0.025]) {
              box(parts.yellow, along ? 0.015 : 0.5, 0.004, along ? 0.5 : 0.015, mx + px * off, ROAD_Y + 0.002, mz + pz * off);
            }
            for (const off of [-0.25, 0.25]) {
              const dx = c.x + DX[d] * 0.3 + px * off;
              const dz = c.z + DZ[d] * 0.3 + pz * off;
              box(parts.white, along ? 0.02 : 0.16, 0.004, along ? 0.16 : 0.02, dx, ROAD_Y + 0.002, dz);
            }
          }
        } else if (g.oneWay.has(g.idx(x, z))) {
          const d = g.oneWay.get(g.idx(x, z))!;
          const along = DZ[d] !== 0;
          // Dashed white centre line, then an arrow: a shaft and a head.
          for (const t of [-0.37, -0.12, 0.12, 0.37]) {
            box(parts.white, along ? 0.02 : 0.1, 0.004, along ? 0.1 : 0.02, c.x + (along ? 0 : t), ROAD_Y + 0.002, c.z + (along ? t : 0));
          }
          for (const side of [-1, 1]) {
            const fx = DX[d];
            const fz = DZ[d];
            const ox = side * 0.22 * (along ? 1 : 0);
            const oz = side * 0.22 * (along ? 0 : 1);
            // A three-sided cylinder is a triangle prism; turn one corner to face travel.
            const head = new THREE.CylinderGeometry(0.1, 0.1, 0.004, 3);
            head.rotateY(Math.atan2(fx, fz));
            head.translate(c.x + ox + fx * 0.07, ROAD_Y + 0.002, c.z + oz + fz * 0.07);
            parts.white.push(head);
            box(parts.white, along ? 0.035 : 0.18, 0.004, along ? 0.18 : 0.035, c.x + ox - fx * 0.1, ROAD_Y + 0.002, c.z + oz - fz * 0.1);
          }
        } else if (n <= 2) {
          for (const d of DIRS) {
            if (!(mask & (1 << d))) continue;
            const along = DZ[d] !== 0;
            for (const t of [0.12, 0.37]) {
              box(parts.yellow, along ? 0.03 : 0.15, 0.004, along ? 0.15 : 0.03, c.x + DX[d] * t, ROAD_Y + 0.002, c.z + DZ[d] * t);
            }
          }
        } else {
          // Crosswalk stripes on each connected edge.
          for (const d of DIRS) {
            if (!(mask & (1 << d))) continue;
            const along = DZ[d] !== 0;
            for (let k = -2.5; k <= 2.5; k++) {
              const off = k * 0.13;
              const px = c.x + DX[d] * 0.38 + (along ? off : 0);
              const pz = c.z + DZ[d] * 0.38 + (along ? 0 : off);
              box(parts.white, along ? 0.06 : 0.14, 0.004, along ? 0.14 : 0.06, px, ROAD_Y + 0.002, pz);
            }
          }
        }
      }
    }
    for (const key of Object.keys(parts) as (keyof typeof parts)[]) {
      const list = parts[key];
      if (list.length === 0) continue;
      const merged = mergeGeometries(list);
      for (const p of list) p.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, this.materials[key]);
      mesh.receiveShadow = true;
      mesh.castShadow = key === 'curb';
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
  }
}
