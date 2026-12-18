import * as THREE from 'three';
import { tileCenter } from '../sim/grid';
import { Happening } from '../sim/happenings';
import { World } from '../sim/world';

/** A light beam, a spinning gem and a pulsing ring over the venue of a crowd event. */
export class HappeningView {
  readonly group = new THREE.Group();
  private beam: THREE.Mesh;
  private gem: THREE.Mesh;
  private ring: THREE.Mesh;
  private t = 0;

  constructor(private world: World) {
    const beamGeo = new THREE.CylinderGeometry(0.18, 0.32, 4, 16, 1, true);
    beamGeo.translate(0, 2, 0);
    this.beam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
    );
    this.gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22), new THREE.MeshLambertMaterial({ color: 0xffb703, emissive: 0x6b4500 }));
    const ringGeo = new THREE.RingGeometry(0.45, 0.55, 40);
    ringGeo.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.7, depthWrite: false }));
    this.ring.position.y = 0.04;
    this.group.add(this.beam, this.gem, this.ring);
    this.group.visible = false;
  }

  show(h: Happening | null): void {
    this.group.visible = !!h;
    if (!h) return;
    const c = tileCenter(this.world.grid, h.x, h.z);
    this.group.position.set(c.x, 0, c.z);
  }

  update(dt: number): void {
    if (!this.group.visible) return;
    this.t += dt;
    this.gem.position.y = 2.4 + Math.sin(this.t * 2) * 0.15;
    this.gem.rotation.y += dt * 1.5;
    const pulse = (this.t % 1.6) / 1.6;
    this.ring.scale.setScalar(1 + pulse * 1.8);
    (this.ring.material as THREE.MeshBasicMaterial).opacity = 0.7 * (1 - pulse);
  }
}
