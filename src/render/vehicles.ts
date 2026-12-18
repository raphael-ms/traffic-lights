import * as THREE from 'three';
import { Vehicle } from '../sim/vehicle';

const CAP = 4000;

/** Instanced low-poly vehicles: a body and a cabin per car. */
export class VehicleView {
  readonly group = new THREE.Group();
  private bodies: THREE.InstancedMesh;
  private cabins: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor() {
    const body = new THREE.BoxGeometry(1, 1, 1);
    body.translate(0, 0.5, 0);
    this.bodies = new THREE.InstancedMesh(body, new THREE.MeshLambertMaterial({ color: 0xffffff }), CAP);
    this.cabins = new THREE.InstancedMesh(body, new THREE.MeshLambertMaterial({ color: 0xffffff }), CAP);
    for (const m of [this.bodies, this.cabins]) {
      m.count = 0;
      m.castShadow = true;
      m.frustumCulled = false;
      this.group.add(m);
    }
  }

  update(vehicles: Vehicle[]): void {
    const d = this.dummy;
    const n = Math.min(vehicles.length, CAP);
    for (let i = 0; i < n; i++) {
      const v = vehicles[i];
      const isBus = v.kind === 'bus';
      const w = isBus ? 0.2 : 0.16;
      d.position.set(v.x, 0.035, v.z);
      d.rotation.set(0, v.heading, 0);
      d.scale.set(w, isBus ? 0.16 : 0.075, v.length * 0.92);
      d.updateMatrix();
      this.bodies.setMatrixAt(i, d.matrix);
      this.bodies.setColorAt(i, this.color.set(v.color));
      // Cabin: glass-coloured box on top, slightly to the rear.
      const back = isBus ? 0 : -0.03;
      d.position.set(v.x + Math.sin(v.heading) * back, isBus ? 0.19 : 0.11, v.z + Math.cos(v.heading) * back);
      d.scale.set(w * 0.86, isBus ? 0.03 : 0.06, v.length * (isBus ? 0.88 : 0.5));
      d.updateMatrix();
      this.cabins.setMatrixAt(i, d.matrix);
      this.cabins.setColorAt(i, this.color.set(isBus ? 0xf1faee : 0x2b3440));
    }
    this.bodies.count = n;
    this.cabins.count = n;
    for (const m of [this.bodies, this.cabins]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
