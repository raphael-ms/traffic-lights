import * as THREE from 'three';
import { Building } from '../sim/buildings';
import { World } from '../sim/world';
import { tileCenter } from '../sim/grid';

const CAP = 4096;

const HOME_WALLS = [0xf2e8cf, 0xe9c46a, 0xf4a261, 0xe5b3a5, 0xa8dadc, 0xfaf3dd];
const ROOFS = [0xbc4749, 0x8d5524, 0x6d6875, 0x5a7d5a, 0x9c6644];
const OFFICE = [0x8ecae6, 0x94a3b8, 0xa5b4c3, 0x7fa7c9, 0xb8c4d6];
const SHOP_WALLS = [0xffd6a5, 0xfdffb6, 0xcaffbf, 0xffc6ff];
const AWNINGS = [0xe63946, 0x2a9d8f, 0xf4a261, 0x457b9d];

function makeInstanced(geo: THREE.BufferGeometry, mat: THREE.Material, shadow = true): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, CAP);
  m.count = 0;
  m.castShadow = shadow;
  m.receiveShadow = true;
  m.frustumCulled = false;
  return m;
}

/** Low-poly instanced buildings: lots, bodies, pyramid roofs, awnings and warnings. */
export class BuildingView {
  readonly group = new THREE.Group();
  private lots: THREE.InstancedMesh;
  private bodies: THREE.InstancedMesh;
  private roofs: THREE.InstancedMesh;
  private awnings: THREE.InstancedMesh;
  private warnings: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private warnList: Building[] = [];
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

    this.lots = makeInstanced(lotGeo, new THREE.MeshLambertMaterial({ color: 0xcfcab8 }), false);
    this.bodies = makeInstanced(unitBox, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    this.roofs = makeInstanced(roofGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    this.awnings = makeInstanced(unitBox, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    this.warnings = makeInstanced(warnGeo, new THREE.MeshBasicMaterial({ color: 0xff3b30 }), false);
    this.group.add(this.lots, this.bodies, this.roofs, this.awnings, this.warnings);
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

  rebuild(): void {
    const g = this.world.grid;
    let nb = 0;
    let nr = 0;
    let na = 0;
    this.warnList = [];
    const list = this.world.buildings.list;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const c = tileCenter(g, b.x, b.z);
      // facing: 0=N(-z) 1=E 2=S 3=W. Rotate so local +z points at the road.
      const rot = b.facing === -1 ? 0 : [Math.PI, Math.PI / 2, 0, -Math.PI / 2][b.facing];
      const v = b.variant;
      this.put(this.lots, i, c.x, 0, c.z, 1, 1, 1, 0);
      if (b.kind === 'home') {
        if (b.level === 1) {
          this.put(this.bodies, nb++, c.x, 0.03, c.z, 0.55, 0.36, 0.5, rot, HOME_WALLS[v % HOME_WALLS.length]);
          this.put(this.roofs, nr++, c.x, 0.39, c.z, 0.62, 0.28, 0.58, rot, ROOFS[v % ROOFS.length]);
        } else {
          const h = b.level === 2 ? 0.8 : 1.5;
          this.put(this.bodies, nb++, c.x, 0.03, c.z, 0.7, h, 0.7, rot, HOME_WALLS[v % HOME_WALLS.length]);
          this.put(this.bodies, nb++, c.x, 0.03 + h, c.z, 0.74, 0.05, 0.74, rot, ROOFS[v % ROOFS.length]);
        }
      } else if (b.kind === 'work') {
        const h = [0, 0.55, 1.3, 2.6][b.level];
        this.put(this.bodies, nb++, c.x, 0.03, c.z, 0.78, h, 0.78, rot, OFFICE[v % OFFICE.length]);
        this.put(this.bodies, nb++, c.x, 0.03 + h, c.z, 0.5, 0.08, 0.5, rot, 0x6b7280);
      } else {
        const h = [0, 0.35, 0.6, 1.0][b.level];
        this.put(this.bodies, nb++, c.x, 0.03, c.z, 0.8, h, 0.66, rot, SHOP_WALLS[v % SHOP_WALLS.length]);
        // Awning sits on the road-facing side.
        const ox = Math.sin(rot) * 0.38;
        const oz = Math.cos(rot) * 0.38;
        this.put(this.awnings, na++, c.x + ox, 0.24, c.z + oz, 0.8, 0.04, 0.16, rot, AWNINGS[v % AWNINGS.length]);
      }
      if (b.facing === -1) this.warnList.push(b);
    }
    this.lots.count = list.length;
    this.bodies.count = nb;
    this.roofs.count = nr;
    this.awnings.count = na;
    for (const m of [this.lots, this.bodies, this.roofs, this.awnings]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.updateWarnings(0);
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
