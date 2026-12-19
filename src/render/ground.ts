import * as THREE from 'three';
import { Grid } from '../sim/grid';

/** Ground plane, grid lines over the unlocked area, and a dimmed locked area. */
export class GroundView {
  readonly group = new THREE.Group();
  readonly pickPlane: THREE.Mesh;
  private gridLines: THREE.LineSegments | null = null;
  private unlockedMesh: THREE.Mesh;

  constructor(private grid: Grid) {
    const outer = new THREE.Mesh(
      new THREE.PlaneGeometry(grid.width + 40, grid.height + 40),
      new THREE.MeshLambertMaterial({ color: 0x9db88a }),
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.02;
    outer.receiveShadow = true;
    this.group.add(outer);
    this.pickPlane = outer;

    this.unlockedMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshLambertMaterial({ color: 0xb4d39b }),
    );
    this.unlockedMesh.rotation.x = -Math.PI / 2;
    this.unlockedMesh.position.y = -0.01;
    this.unlockedMesh.receiveShadow = true;
    this.group.add(this.unlockedMesh);

    this.refresh();
  }

  /** Rebuild after the unlocked area changes. */
  /** Settled snow, 0 (none) to 1 (a white blanket). */
  setSnow(cover: number): void {
    const white = 0xeef3f7;
    ((this.pickPlane.material as THREE.MeshLambertMaterial).color).setHex(0x9db88a).lerp(new THREE.Color(white), cover * 0.85);
    ((this.unlockedMesh.material as THREE.MeshLambertMaterial).color).setHex(0xb4d39b).lerp(new THREE.Color(white), cover * 0.9);
  }

  refresh(): void {
    const u = this.grid.unlocked;
    const w = u.maxX - u.minX;
    const h = u.maxZ - u.minZ;
    const ox = u.minX - this.grid.width / 2;
    const oz = u.minZ - this.grid.height / 2;
    this.unlockedMesh.scale.set(w, h, 1);
    this.unlockedMesh.position.x = ox + w / 2;
    this.unlockedMesh.position.z = oz + h / 2;

    if (this.gridLines) {
      this.group.remove(this.gridLines);
      this.gridLines.geometry.dispose();
    }
    const pts: number[] = [];
    for (let x = 0; x <= w; x++) pts.push(ox + x, 0, oz, ox + x, 0, oz + h);
    for (let z = 0; z <= h; z++) pts.push(ox, 0, oz + z, ox + w, 0, oz + z);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.gridLines = new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.07 }),
    );
    this.gridLines.position.y = 0.001;
    this.group.add(this.gridLines);
  }
}
