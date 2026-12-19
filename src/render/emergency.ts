import * as THREE from 'three';
import { Emergency } from '../sim/emergencies';
import { tileCenter } from '../sim/grid';
import { World } from '../sim/world';

/** A flashing red cross and a pulsing ring over a building that called for help. */
export class EmergencyView {
  readonly group = new THREE.Group();
  private cross: THREE.Group;
  private ring: THREE.Mesh;
  private crossMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  private t = 0;

  constructor(private world: World) {
    this.cross = new THREE.Group();
    const bar = new THREE.BoxGeometry(0.34, 0.1, 0.1);
    const a = new THREE.Mesh(bar, this.crossMat);
    const b = new THREE.Mesh(bar, this.crossMat);
    b.rotation.z = Math.PI / 2;
    this.cross.add(a, b);
    const ringGeo = new THREE.RingGeometry(0.42, 0.52, 40);
    ringGeo.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.8, depthWrite: false }));
    this.ring.position.y = 0.04;
    this.group.add(this.cross, this.ring);
    this.group.visible = false;
  }

  show(e: Emergency | null): void {
    this.group.visible = !!e;
    if (!e) return;
    const c = tileCenter(this.world.grid, e.x, e.z);
    this.group.position.set(c.x, 0, c.z);
  }

  update(dt: number, camera: THREE.Camera): void {
    if (!this.group.visible) return;
    this.t += dt;
    this.cross.position.y = 1.7 + Math.sin(this.t * 3) * 0.08;
    // Face the camera around the vertical axis so the cross always reads.
    this.cross.rotation.y = Math.atan2(camera.position.x - this.group.position.x, camera.position.z - this.group.position.z);
    const on = Math.floor(this.t * 3) % 2 === 0;
    this.crossMat.color.setRGB(on ? 3 : 1, on ? 0.2 : 0.12, on ? 0.15 : 0.1);
    const pulse = (this.t % 1.1) / 1.1;
    this.ring.scale.setScalar(1 + pulse * 1.6);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - pulse);
  }
}
