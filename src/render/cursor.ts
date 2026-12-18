import * as THREE from 'three';
import { Grid, tileCenter } from '../sim/grid';

/** Translucent tile highlight that follows the pointer. */
export class TileCursor {
  readonly mesh: THREE.Mesh;
  private mat: THREE.MeshBasicMaterial;

  constructor(private grid: Grid) {
    this.mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96), this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0.06;
    this.mesh.visible = false;
    this.mesh.renderOrder = 10;
  }

  show(x: number, z: number, ok = true): void {
    const c = tileCenter(this.grid, x, z);
    this.mesh.position.x = c.x;
    this.mesh.position.z = c.z;
    this.mat.color.set(ok ? 0xffffff : 0xff5555);
    this.mesh.visible = true;
  }

  hide(): void {
    this.mesh.visible = false;
  }
}
