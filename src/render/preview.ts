import * as THREE from 'three';
import { Grid, tileCenter } from '../sim/grid';
import { TileXZ } from '../game/paths';

const MAX = 512;

/** Ghost tiles shown while dragging a build tool. */
export class PreviewView {
  readonly mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private ok = new THREE.Color(0x7be07b);
  private bad = new THREE.Color(0xff6060);

  constructor(private grid: Grid) {
    const geo = new THREE.PlaneGeometry(0.94, 0.94);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.count = 0;
    this.mesh.renderOrder = 11;
    this.mesh.frustumCulled = false;
  }

  show(tiles: TileXZ[], valid: (t: TileXZ) => boolean): void {
    const n = Math.min(tiles.length, MAX);
    for (let i = 0; i < n; i++) {
      const t = tiles[i];
      const c = tileCenter(this.grid, t.x, t.z);
      this.dummy.position.set(c.x, 0.07, c.z);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, valid(t) ? this.ok : this.bad);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.mesh.count = 0;
  }
}
