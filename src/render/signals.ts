import * as THREE from 'three';
import { DIRS, DX, DZ, opposite, tileCenter, turnRight } from '../sim/grid';
import { Axis, Light } from '../sim/signal';
import { World } from '../sim/world';

const CAP = 2048;
const LIGHT_COLORS: Record<Light, number> = { green: 0x2ecc71, yellow: 0xf1c40f, red: 0xe74c3c };

interface Head {
  tile: number;
  axis: Axis;
}

/** Signal poles, lamp heads (coloured by current state) and stop lines. */
export class SignalView {
  readonly group = new THREE.Group();
  private poles: THREE.InstancedMesh;
  private boxes: THREE.InstancedMesh;
  private lamps: THREE.InstancedMesh;
  private stopLines: THREE.InstancedMesh;
  private heads: Head[] = [];
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(private world: World) {
    const pole = new THREE.CylinderGeometry(0.018, 0.018, 0.5, 6);
    pole.translate(0, 0.25, 0);
    const box = new THREE.BoxGeometry(0.1, 0.2, 0.07);
    const lamp = new THREE.SphereGeometry(0.05, 8, 6);
    const line = new THREE.BoxGeometry(1, 1, 1);
    this.poles = this.make(pole, new THREE.MeshLambertMaterial({ color: 0x3d4148 }));
    this.boxes = this.make(box, new THREE.MeshLambertMaterial({ color: 0x22252a }));
    this.lamps = this.make(lamp, new THREE.MeshBasicMaterial({ color: 0xffffff }));
    this.stopLines = this.make(line, new THREE.MeshLambertMaterial({ color: 0xf4f4f4, emissive: 0x222222 }));
    this.poles.castShadow = true;
  }

  private make(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(geo, mat, CAP);
    m.count = 0;
    m.frustumCulled = false;
    this.group.add(m);
    return m;
  }

  private put(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rot = 0) {
    const d = this.dummy;
    d.position.set(x, y, z);
    d.rotation.set(0, rot, 0);
    d.scale.set(sx, sy, sz);
    d.updateMatrix();
    m.setMatrixAt(i, d.matrix);
  }

  rebuild(): void {
    const g = this.world.grid;
    this.heads = [];
    let n = 0;
    for (const tile of this.world.signals.keys()) {
      const x = g.xOf(tile);
      const z = g.zOf(tile);
      const c = tileCenter(g, x, z);
      const mask = g.roadMask(x, z);
      for (const d of DIRS) {
        if (!(mask & (1 << d))) continue;
        // Traffic approaching from neighbour d travels in direction opposite(d).
        const travel = opposite(d);
        const r = turnRight(travel);
        const px = c.x + DX[d] * 0.46 + DX[r] * 0.46;
        const pz = c.z + DZ[d] * 0.46 + DZ[r] * 0.46;
        const facing = Math.atan2(DX[d], DZ[d]); // head faces incoming traffic
        this.put(this.poles, n, px, 0.02, pz);
        this.put(this.boxes, n, px, 0.56, pz, 1, 1, 1, facing);
        this.put(this.lamps, n, px + DX[d] * 0.03, 0.56, pz + DZ[d] * 0.03);
        // Stop line across the incoming lane at the junction edge.
        const along = DZ[d] !== 0;
        this.put(this.stopLines, n, c.x + DX[d] * 0.5 + DX[r] * 0.22, 0.024, c.z + DZ[d] * 0.5 + DZ[r] * 0.22, along ? 0.42 : 0.04, 0.004, along ? 0.04 : 0.42);
        this.heads.push({ tile, axis: (travel % 2) as Axis });
        n++;
      }
    }
    for (const m of [this.poles, this.boxes, this.lamps, this.stopLines]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
    this.update();
  }

  /** Lamps glow brighter than white at night, so the bloom pass gives them a halo. */
  private glow = 1;

  setNight(n: number): void {
    this.glow = 1 + Math.max(0, (n - 0.3) / 0.7) * 1.8;
  }

  /** Refresh lamp colours from signal state. */
  update(): void {
    for (let i = 0; i < this.heads.length; i++) {
      const h = this.heads[i];
      const sig = this.world.signals.get(h.tile);
      const light = sig ? sig.lightFor(h.axis) : 'red';
      this.lamps.setColorAt(i, this.color.set(LIGHT_COLORS[light]).multiplyScalar(this.glow));
    }
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }
}
