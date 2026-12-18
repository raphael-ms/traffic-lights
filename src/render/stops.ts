import * as THREE from 'three';
import { DX, DZ, E, N, S, W, tileCenter } from '../sim/grid';
import { StopKind, World } from '../sim/world';

const CAP = 1024;
const PEOPLE_PER_STOP = 8;
const KIND_COLOR: Record<StopKind, number> = { bus: 0x2f80ed, taxi: 0xf2c94c, rideshare: 0x9b51e0 };
const PEOPLE_COLORS = [0xe63946, 0x457b9d, 0x2a9d8f, 0xf4a261, 0x6d6875, 0x264653];

/** Stop shelters/signs on both curbs, a painted bay, and waiting people. */
export class StopView {
  readonly group = new THREE.Group();
  private roofs: THREE.InstancedMesh;
  private posts: THREE.InstancedMesh;
  private bays: THREE.InstancedMesh;
  private people: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  /** Per stop: tile and sidewalk anchor for waiting people. */
  private anchors: { tile: number; x: number; z: number; ax: number; az: number }[] = [];

  constructor(
    private world: World,
    private waitingAt: (tile: number) => number,
  ) {
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const person = new THREE.CylinderGeometry(0.025, 0.03, 0.12, 6);
    person.translate(0, 0.06, 0);
    this.roofs = this.make(box, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    this.posts = this.make(box, new THREE.MeshLambertMaterial({ color: 0x4a4f57 }));
    this.bays = this.make(box, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
    this.people = this.make(person, new THREE.MeshLambertMaterial({ color: 0xffffff }), CAP * PEOPLE_PER_STOP);
  }

  private make(geo: THREE.BufferGeometry, mat: THREE.Material, cap = CAP * 2): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.count = 0;
    m.castShadow = true;
    m.frustumCulled = false;
    this.group.add(m);
    return m;
  }

  private put(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number, color?: number) {
    const d = this.dummy;
    d.position.set(x, y, z);
    d.rotation.set(0, 0, 0);
    d.scale.set(sx, sy, sz);
    d.updateMatrix();
    m.setMatrixAt(i, d.matrix);
    if (color !== undefined) m.setColorAt(i, this.color.set(color));
  }

  rebuild(): void {
    const g = this.world.grid;
    let n = 0;
    let bays = 0;
    this.anchors = [];
    for (const [tile, kind] of this.world.stops) {
      const x = g.xOf(tile);
      const z = g.zOf(tile);
      const c = tileCenter(g, x, z);
      const mask = g.roadMask(x, z);
      const ns = (mask & ((1 << N) | (1 << S))) !== 0;
      const sides = ns ? [E, W] : [N, S];
      const col = KIND_COLOR[kind];
      for (const side of sides) {
        const sx = c.x + DX[side] * 0.49;
        const sz = c.z + DZ[side] * 0.49;
        if (kind === 'bus') {
          this.put(this.roofs, n, sx, 0.2, sz, ns ? 0.1 : 0.4, 0.025, ns ? 0.4 : 0.1, col);
          this.put(this.posts, n, sx - (ns ? 0 : 0.18), 0, sz - (ns ? 0.18 : 0), 0.02, 0.2, 0.02);
        } else {
          this.put(this.roofs, n, sx, 0.22, sz, ns ? 0.02 : 0.12, 0.09, ns ? 0.12 : 0.02, col);
          this.put(this.posts, n, sx, 0, sz, 0.02, 0.22, 0.02);
        }
        n++;
        this.put(this.bays, bays++, c.x + DX[side] * 0.22, 0.021, c.z + DZ[side] * 0.22, ns ? 0.3 : 0.8, 0.003, ns ? 0.8 : 0.3, col);
      }
      const side = sides[0];
      this.anchors.push({ tile, x: c.x + DX[side] * 0.52, z: c.z + DZ[side] * 0.52, ax: ns ? 0 : 0.07, az: ns ? 0.07 : 0 });
    }
    this.roofs.count = n;
    this.posts.count = n;
    this.bays.count = bays;
    for (const m of [this.roofs, this.posts, this.bays]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    this.update();
  }

  update(): void {
    let n = 0;
    for (const a of this.anchors) {
      const count = Math.min(PEOPLE_PER_STOP, this.waitingAt(a.tile));
      for (let i = 0; i < count; i++) {
        const off = i - (PEOPLE_PER_STOP - 1) / 2;
        this.put(this.people, n++, a.x + a.ax * off, 0.03, a.z + a.az * off, 1, 1, 1, PEOPLE_COLORS[(a.tile + i) % PEOPLE_COLORS.length]);
      }
    }
    this.people.count = n;
    this.people.instanceMatrix.needsUpdate = true;
    if (this.people.instanceColor) this.people.instanceColor.needsUpdate = true;
  }
}
