import * as THREE from 'three';
import { Building, STADIUM_EVERY, isStadium } from '../sim/buildings';
import { World } from '../sim/world';
import { tileCenter } from '../sim/grid';

const CAP = 4096;
/** Window bands and lamps can outnumber buildings several times over. */
const GLASS_CAP = 49152;

const HOME_WALLS = [0xf2e8cf, 0xe9c46a, 0xf4a261, 0xe5b3a5, 0xa8dadc, 0xfaf3dd];
const APARTMENT_WALLS = [0xe8dcc8, 0xd6c6b0, 0xc9b79c, 0xe3d5ca, 0xcdd5c0, 0xd8c3a5];
const ROOFS = [0xbc4749, 0x8d5524, 0x6d6875, 0x5a7d5a, 0x9c6644];
const OFFICE = [0x8ecae6, 0x94a3b8, 0xa5b4c3, 0x7fa7c9, 0xb8c4d6];
const TOWER_GLASS = [0x5f8fb4, 0x6b9ac4, 0x4f7c9a, 0x7aa6c2];
const SHOP_WALLS = [0xffd6a5, 0xfdffb6, 0xcaffbf, 0xffc6ff, 0xf1f1f1];
const AWNINGS = [0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d, 0x8338ec];
const TEAM = [0xd62828, 0x1d4ed8, 0x15803d, 0xf59e0b, 0x7c3aed];
const GLASS = 0x34495e;
const ROOF_DARK = 0x6b7280;
const ROOF_SLAB = 0x8a8f98;
const CONCRETE = 0xd9d4c7;
const DOOR = 0x5b4636;
const PITCH = 0x3f9b4b;
const WHITE = 0xf8fafc;
/** Warm window light at night. */
const LIT = new THREE.Color(1, 0.8, 0.45);

function makeInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, cap = CAP, shadow = true): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, cap);
  m.count = 0;
  m.castShadow = shadow;
  m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}

/** Stadium stands: an outer wall with seating sloping down to the pitch. */
function standsGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.3, 0),
    new THREE.Vector2(0.47, 0),
    new THREE.Vector2(0.47, 0.24),
    new THREE.Vector2(0.44, 0.24),
    new THREE.Vector2(0.3, 0.05),
  ];
  profile.push(profile[0].clone());
  const geo = new THREE.LatheGeometry(profile, 20);
  geo.computeVertexNormals();
  return geo;
}

/** One building part to place: a box (or other mesh) in the building's local frame. */
interface Part {
  mesh: THREE.InstancedMesh;
  /** Offset from the tile centre in local space; +z faces the access road. */
  lx: number;
  lz: number;
  y: number;
  sx: number;
  sy: number;
  sz: number;
  color: number;
}

/**
 * Low-poly instanced buildings. Each kind and density level has its own look:
 * houses and apartment blocks, offices and towers, corner stores, supermarkets
 * and malls, and stadiums. Window bands glow at night.
 */
export class BuildingView {
  readonly group = new THREE.Group();
  private lots: THREE.InstancedMesh;
  private bodies: THREE.InstancedMesh;
  private roofs: THREE.InstancedMesh;
  private accents: THREE.InstancedMesh;
  private glass: THREE.InstancedMesh;
  private stands: THREE.InstancedMesh;
  private warnings: THREE.InstancedMesh;
  private glassMat: THREE.MeshLambertMaterial;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private warnList: Building[] = [];
  private counts = new Map<THREE.InstancedMesh, number>();
  private time = 0;

  constructor(private world: World) {
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    unitBox.translate(0, 0.5, 0);
    const lotGeo = new THREE.BoxGeometry(0.92, 0.03, 0.92);
    lotGeo.translate(0, 0.015, 0);
    const roofGeo = new THREE.ConeGeometry(0.5 * Math.SQRT2, 1, 4, 1);
    roofGeo.rotateY(Math.PI / 4);
    roofGeo.translate(0, 0.5, 0);
    const warnGeo = new THREE.OctahedronGeometry(0.12);

    this.glassMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x000000 });
    this.lots = makeInstanced(lotGeo, new THREE.MeshLambertMaterial({ color: 0xcfcab8 }), CAP, false);
    this.bodies = makeInstanced(unitBox, new THREE.MeshLambertMaterial({ color: 0xffffff }), CAP * 4);
    this.roofs = makeInstanced(roofGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    this.accents = makeInstanced(unitBox, new THREE.MeshLambertMaterial({ color: 0xffffff }), CAP * 4);
    this.glass = makeInstanced(unitBox, this.glassMat, GLASS_CAP, false);
    this.stands = makeInstanced(standsGeometry(), new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 256);
    this.warnings = makeInstanced(warnGeo, new THREE.MeshBasicMaterial({ color: 0xff3b30 }), CAP, false);
    this.group.add(this.lots, this.bodies, this.roofs, this.accents, this.glass, this.stands, this.warnings);
  }

  /** 0 by day, 1 at night: windows and floodlights light up. */
  setNight(n: number): void {
    this.glassMat.emissive.copy(LIT).multiplyScalar(0.95 * n);
  }

  private put(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, rot: number, color?: number) {
    const d = this.dummy;
    d.position.set(x, y, z);
    d.rotation.set(0, rot, 0);
    d.scale.set(sx, sy, sz);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
    if (color !== undefined) mesh.setColorAt(i, this.color.set(color));
  }

  /** Place a part of a building at tile centre (cx, cz), turned by rot. */
  private add(cx: number, cz: number, rot: number, p: Part): void {
    const n = this.counts.get(p.mesh) ?? 0;
    if (n >= p.mesh.instanceMatrix.count) return;
    const s = Math.sin(rot);
    const c = Math.cos(rot);
    this.put(p.mesh, n, cx + p.lx * c + p.lz * s, p.y, cz - p.lx * s + p.lz * c, p.sx, p.sy, p.sz, rot, p.color);
    this.counts.set(p.mesh, n + 1);
  }

  rebuild(): void {
    const g = this.world.grid;
    this.counts.clear();
    this.warnList = [];
    const list = this.world.buildings.list;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const c = tileCenter(g, b.x, b.z);
      // facing: 0=N(-z) 1=E 2=S 3=W. Rotate so local +z points at the road.
      const rot = b.facing === -1 ? 0 : [Math.PI, Math.PI / 2, 0, -Math.PI / 2][b.facing];
      this.put(this.lots, i, c.x, 0, c.z, 1, 1, 1, 0);
      const part = (mesh: THREE.InstancedMesh, lx: number, lz: number, y: number, sx: number, sy: number, sz: number, color: number) =>
        this.add(c.x, c.z, rot, { mesh, lx, lz, y, sx, sy, sz, color });
      if (b.kind === 'home') this.home(b, part);
      else if (isStadium(b)) this.stadium(b, part);
      else if (b.kind === 'work') this.work(b, part);
      else this.shop(b, part);
      if (b.facing === -1) this.warnList.push(b);
    }
    this.lots.count = list.length;
    for (const m of [this.bodies, this.roofs, this.accents, this.glass, this.stands]) {
      m.count = this.counts.get(m) ?? 0;
    }
    for (const m of [this.lots, this.bodies, this.roofs, this.accents, this.glass, this.stands]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.updateWarnings(0);
  }

  /** Horizontal window strips wrapped around a box, one per floor. */
  private bands(part: PartFn, y0: number, h: number, sx: number, sz: number, floor: number, lx = 0, lz = 0): void {
    for (let y = y0 + floor * 0.55; y + 0.06 < y0 + h - 0.04; y += floor) part(this.glass, lx, lz, y, sx + 0.02, 0.06, sz + 0.02, GLASS);
  }

  private home(b: Building, part: PartFn): void {
    const v = b.variant;
    const base = 0.03;
    if (b.level === 1) {
      const wall = HOME_WALLS[v % HOME_WALLS.length];
      part(this.bodies, 0, 0, base, 0.55, 0.36, 0.5, wall);
      part(this.roofs, 0, 0, base + 0.36, 0.62, 0.28, 0.58, ROOFS[v % ROOFS.length]);
      part(this.accents, 0, 0.251, base, 0.11, 0.2, 0.02, DOOR);
      part(this.glass, -0.17, 0.251, base + 0.14, 0.1, 0.1, 0.02, GLASS);
      part(this.glass, 0.17, 0.251, base + 0.14, 0.1, 0.1, 0.02, GLASS);
      if (v % 3 === 0) part(this.accents, 0.15, -0.1, base + 0.4, 0.07, 0.22, 0.07, 0x7f5539);
      // A garden fence on some lots.
      if (v % 4 === 1) part(this.accents, 0, 0.4, base, 0.8, 0.06, 0.02, WHITE);
      return;
    }
    const wall = APARTMENT_WALLS[v % APARTMENT_WALLS.length];
    const h = b.level === 2 ? 0.8 : 1.5;
    const w = b.level === 2 ? 0.7 : 0.66;
    part(this.bodies, 0, 0, base, w, h, w, wall);
    this.bands(part, base, h, w, w, 0.24);
    part(this.bodies, 0, 0, base + h, w + 0.04, 0.05, w + 0.04, ROOFS[v % ROOFS.length]);
    part(this.accents, 0, w / 2 + 0.005, base, 0.16, 0.18, 0.02, DOOR);
    // Balconies on the street side of taller blocks.
    if (b.level === 3) {
      for (let y = base + 0.3; y < base + h - 0.2; y += 0.24) part(this.accents, 0, w / 2 + 0.03, y, w * 0.6, 0.03, 0.06, CONCRETE);
    }
    // Rooftop water tank or stair house.
    if (v % 2 === 0) part(this.accents, -0.12, -0.1, base + h + 0.05, 0.14, 0.12, 0.14, ROOF_DARK);
  }

  private work(b: Building, part: PartFn): void {
    const v = b.variant;
    const base = 0.03;
    if (b.level === 1) {
      // Low workshop with a loading door and rooftop units.
      const wall = OFFICE[v % OFFICE.length];
      part(this.bodies, 0, 0, base, 0.78, 0.5, 0.7, wall);
      this.bands(part, base, 0.5, 0.78, 0.7, 0.3);
      part(this.accents, 0.18, 0.355, base, 0.26, 0.26, 0.02, ROOF_DARK);
      part(this.bodies, 0, 0, base + 0.5, 0.8, 0.04, 0.72, ROOF_SLAB);
      part(this.accents, -0.15, -0.1, base + 0.54, 0.18, 0.1, 0.16, 0xa0a6ad);
      return;
    }
    if (b.level === 2) {
      const wall = OFFICE[v % OFFICE.length];
      part(this.bodies, 0, 0, base, 0.76, 1.3, 0.76, wall);
      this.bands(part, base, 1.3, 0.76, 0.76, 0.2);
      part(this.bodies, 0, 0, base + 1.3, 0.5, 0.1, 0.5, ROOF_DARK);
      part(this.glass, 0, 0.385, base, 0.3, 0.16, 0.02, GLASS);
      return;
    }
    // Towers in three styles.
    const style = v % 3;
    if (style === 0) {
      // Glass tower with thin mullion strips and a crown.
      const tint = TOWER_GLASS[v % TOWER_GLASS.length];
      part(this.bodies, 0, 0, base, 0.7, 2.6, 0.7, tint);
      this.bands(part, base, 2.6, 0.7, 0.7, 0.16);
      part(this.bodies, 0, 0, base + 2.6, 0.74, 0.08, 0.74, CONCRETE);
      part(this.bodies, 0, 0, base + 2.68, 0.4, 0.14, 0.4, ROOF_DARK);
    } else if (style === 1) {
      // Setback tower: wide base, slimmer upper tier and an antenna.
      const wall = OFFICE[v % OFFICE.length];
      part(this.bodies, 0, 0, base, 0.8, 1.4, 0.8, wall);
      this.bands(part, base, 1.4, 0.8, 0.8, 0.2);
      part(this.bodies, 0, 0, base + 1.4, 0.58, 1.2, 0.58, wall);
      this.bands(part, base + 1.4, 1.2, 0.58, 0.58, 0.2);
      part(this.bodies, 0, 0, base + 2.6, 0.62, 0.05, 0.62, ROOF_DARK);
      part(this.accents, 0, 0, base + 2.65, 0.03, 0.6, 0.03, 0xb0b5bb);
      part(this.glass, 0, 0, base + 3.25, 0.06, 0.06, 0.06, 0xff4d4d);
    } else {
      // Slab block with vertical fins.
      const wall = OFFICE[(v >> 2) % OFFICE.length];
      part(this.bodies, 0, 0, base, 0.82, 2.2, 0.6, wall);
      this.bands(part, base, 2.2, 0.82, 0.6, 0.2);
      for (const fx of [-0.3, 0, 0.3]) part(this.accents, fx, 0.31, base, 0.04, 2.2, 0.04, CONCRETE);
      part(this.bodies, 0, 0, base + 2.2, 0.86, 0.06, 0.64, ROOF_DARK);
      part(this.accents, 0.2, -0.1, base + 2.26, 0.2, 0.14, 0.2, 0xa0a6ad);
    }
  }

  private shop(b: Building, part: PartFn): void {
    const v = b.variant;
    const base = 0.03;
    const brand = AWNINGS[v % AWNINGS.length];
    const wall = SHOP_WALLS[v % SHOP_WALLS.length];
    if (b.level === 1) {
      // Corner store: striped awning, shop window and a roof sign.
      part(this.bodies, 0, 0, base, 0.8, 0.36, 0.66, wall);
      part(this.glass, 0, 0.335, base + 0.06, 0.56, 0.14, 0.02, GLASS);
      part(this.accents, 0, 0.4, 0.24, 0.8, 0.04, 0.16, brand);
      for (const sx of [-0.26, 0, 0.26]) part(this.accents, sx, 0.47, 0.235, 0.12, 0.045, 0.02, WHITE);
      part(this.bodies, 0, 0, base + 0.36, 0.82, 0.03, 0.68, ROOF_SLAB);
      part(this.accents, 0, 0.25, base + 0.39, 0.4, 0.12, 0.04, brand);
      return;
    }
    if (b.level === 2) {
      // Supermarket: wide and low, glass frontage, brand fascia, trolley bay.
      part(this.bodies, 0, -0.06, base, 0.88, 0.48, 0.74, wall);
      part(this.glass, 0, 0.315, base + 0.04, 0.7, 0.22, 0.02, GLASS);
      part(this.accents, 0, 0.32, base + 0.32, 0.9, 0.12, 0.04, brand);
      part(this.accents, 0, 0.345, base + 0.34, 0.3, 0.08, 0.02, WHITE);
      part(this.bodies, 0, -0.06, base + 0.48, 0.9, 0.03, 0.76, ROOF_SLAB);
      part(this.accents, -0.2, -0.2, base + 0.51, 0.22, 0.08, 0.2, 0xa0a6ad);
      part(this.accents, 0.36, 0.4, base, 0.1, 0.08, 0.06, 0x9ca3af);
      return;
    }
    // Mall: a broad base with an atrium, a glass upper tier and a tall sign.
    part(this.bodies, 0, 0, base, 0.9, 0.5, 0.86, wall);
    part(this.glass, 0, 0.435, base + 0.04, 0.72, 0.36, 0.02, GLASS);
    part(this.accents, 0, 0.45, base + 0.42, 0.92, 0.08, 0.06, brand);
    part(this.glass, 0, -0.05, base + 0.5, 0.66, 0.4, 0.6, 0x7fb3d5);
    part(this.bodies, 0, -0.05, base + 0.9, 0.7, 0.04, 0.64, ROOF_SLAB);
    part(this.accents, 0.36, 0.36, base + 0.5, 0.05, 0.55, 0.05, 0x9ca3af);
    part(this.accents, 0.36, 0.36, base + 1.0, 0.24, 0.16, 0.05, brand);
  }

  private stadium(b: Building, part: PartFn): void {
    const base = 0.03;
    const team = TEAM[Math.floor(b.variant / STADIUM_EVERY) % TEAM.length];
    part(this.bodies, 0, 0, base, 0.6, 0.02, 0.44, PITCH);
    part(this.accents, 0, 0, base + 0.021, 0.01, 0.002, 0.42, WHITE);
    part(this.accents, 0, 0, base + 0.021, 0.12, 0.002, 0.12, WHITE);
    part(this.stands, 0, 0, base, 1, 1, 0.82, team);
    // Floodlight masts at the corners.
    for (const [fx, fz] of [[-0.4, -0.32], [0.4, -0.32], [-0.4, 0.32], [0.4, 0.32]]) {
      part(this.accents, fx, fz, base, 0.03, 0.62, 0.03, 0x9ca3af);
      part(this.glass, fx, fz, base + 0.62, 0.1, 0.06, 0.04, 0xe5e7eb);
    }
  }

  /** Bob the "not connected" markers. */
  updateWarnings(dt: number): void {
    this.time += dt;
    const g = this.world.grid;
    const bob = Math.sin(this.time * 3) * 0.08;
    this.warnList.forEach((b, i) => {
      const c = tileCenter(g, b.x, b.z);
      this.put(this.warnings, i, c.x, 1.1 + bob, c.z, 1, 1.6, 1, this.time * 1.5);
    });
    this.warnings.count = this.warnList.length;
    this.warnings.instanceMatrix.needsUpdate = true;
  }
}

type PartFn = (mesh: THREE.InstancedMesh, lx: number, lz: number, y: number, sx: number, sy: number, sz: number, color: number) => void;
