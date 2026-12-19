import * as THREE from 'three';
import { tileCenter } from '../sim/grid';
import { World } from '../sim/world';

const CAP = 512;

/** Central islands (curb, grass and a little tree) on roundabout tiles. */
export class RoundaboutView {
  readonly group = new THREE.Group();
  private parts: THREE.InstancedMesh[];
  private dummy = new THREE.Object3D();

  constructor(private world: World) {
    const curb = new THREE.CylinderGeometry(0.2, 0.2, 0.04, 20);
    curb.translate(0, 0.02, 0);
    const grass = new THREE.CylinderGeometry(0.175, 0.175, 0.05, 20);
    grass.translate(0, 0.025, 0);
    const ring = new THREE.RingGeometry(0.3, 0.315, 32);
    ring.rotateX(-Math.PI / 2);
    ring.translate(0, 0.023, 0);
    const trunk = new THREE.CylinderGeometry(0.015, 0.02, 0.08, 6);
    trunk.translate(0, 0.09, 0);
    const crown = new THREE.ConeGeometry(0.09, 0.2, 7);
    crown.translate(0, 0.22, 0);
    const mats = [
      new THREE.MeshLambertMaterial({ color: 0xd9d6cf }),
      new THREE.MeshLambertMaterial({ color: 0x7fb069 }),
      new THREE.MeshLambertMaterial({ color: 0xf4f4f4, emissive: 0x222222, transparent: true, opacity: 0.8 }),
      new THREE.MeshLambertMaterial({ color: 0x8d6e4f }),
      new THREE.MeshLambertMaterial({ color: 0x3f7d3a }),
    ];
    this.parts = [curb, grass, ring, trunk, crown].map((g, i) => {
      const m = new THREE.InstancedMesh(g, mats[i], CAP);
      m.count = 0;
      m.castShadow = i !== 2;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
      return m;
    });
  }

  rebuild(): void {
    const g = this.world.grid;
    let n = 0;
    for (const tile of this.world.roundabouts) {
      if (n >= CAP) break;
      const c = tileCenter(g, g.xOf(tile), g.zOf(tile));
      this.dummy.position.set(c.x, 0, c.z);
      this.dummy.updateMatrix();
      for (const m of this.parts) m.setMatrixAt(n, this.dummy.matrix);
      n++;
    }
    for (const m of this.parts) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
