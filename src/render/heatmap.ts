import * as THREE from 'three';
import { Grid, tileCenter } from '../sim/grid';
import { Jam } from '../sim/jams';

const CAP = 4096;
const LOW = new THREE.Color(0x27ae60);
const MID = new THREE.Color(0xf2c94c);
const HIGH = new THREE.Color(0xe74c3c);

/** Congestion overlay on road tiles, plus pulsing rings over jam hotspots. */
export class HeatmapView {
  readonly group = new THREE.Group();
  private tiles: THREE.InstancedMesh;
  private rings: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private jams: Jam[] = [];
  private time = 0;
  visible = false;

  constructor(private grid: Grid) {
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.rotateX(-Math.PI / 2);
    this.tiles = new THREE.InstancedMesh(
      quad,
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false }),
      CAP,
    );
    this.tiles.count = 0;
    this.tiles.renderOrder = 5;
    this.tiles.frustumCulled = false;
    this.tiles.visible = false;
    const ring = new THREE.TorusGeometry(0.42, 0.05, 6, 24);
    ring.rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(ring, new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.85 }), 256);
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    this.group.add(this.tiles, this.rings);
  }

  setVisible(v: boolean): void {
    this.visible = v;
    this.tiles.visible = v;
  }

  setJams(jams: Jam[]): void {
    this.jams = jams.slice(0, 256);
  }

  /** Recolour road tiles from smoothed density (vehicles per tile). */
  updateDensity(density: Float32Array): void {
    if (!this.visible) return;
    const g = this.grid;
    let n = 0;
    for (let i = 0; i < g.tiles.length && n < CAP; i++) {
      if (g.tiles[i] !== 1) continue;
      const c = tileCenter(g, g.xOf(i), g.zOf(i));
      this.dummy.position.set(c.x, 0.03, c.z);
      this.dummy.updateMatrix();
      this.tiles.setMatrixAt(n, this.dummy.matrix);
      const d = Math.min(2, density[i]);
      if (d < 1) this.color.copy(LOW).lerp(MID, d);
      else this.color.copy(MID).lerp(HIGH, d - 1);
      this.tiles.setColorAt(n++, this.color);
    }
    this.tiles.count = n;
    this.tiles.instanceMatrix.needsUpdate = true;
    if (this.tiles.instanceColor) this.tiles.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    this.time += dt;
    const g = this.grid;
    const pulse = 1 + Math.sin(this.time * 5) * 0.12;
    this.jams.forEach((j, i) => {
      const c = tileCenter(g, g.xOf(j.tile), g.zOf(j.tile));
      this.dummy.position.set(c.x, 0.08, c.z);
      const s = pulse * Math.min(1.4, 0.8 + j.vehicles * 0.05);
      this.dummy.scale.set(s, 1, s);
      this.dummy.updateMatrix();
      this.rings.setMatrixAt(i, this.dummy.matrix);
    });
    this.dummy.scale.set(1, 1, 1);
    this.rings.count = this.jams.length;
    this.rings.instanceMatrix.needsUpdate = true;
  }
}
