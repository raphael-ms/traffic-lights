import * as THREE from 'three';
import { Grid, worldToTile } from '../sim/grid';

/** Converts pointer positions into grid tiles via a ground-plane raycast. */
export class TilePicker {
  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private hit = new THREE.Vector3();

  constructor(
    private grid: Grid,
    private camera: THREE.Camera,
    private dom: HTMLElement,
  ) {}

  pick(clientX: number, clientY: number): { x: number; z: number } | null {
    const r = this.dom.getBoundingClientRect();
    this.ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    if (!this.raycaster.ray.intersectPlane(this.plane, this.hit)) return null;
    const t = worldToTile(this.grid, this.hit.x, this.hit.z);
    return this.grid.inBounds(t.x, t.z) ? t : null;
  }
}
