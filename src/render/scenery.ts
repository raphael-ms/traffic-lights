import * as THREE from 'three';
import { Tile, tileCenter } from '../sim/grid';
import { valueNoise } from '../sim/rng';
import { World } from '../sim/world';

const MAX_TREES = 9000;
const MAX_ROCKS = 1200;

/** Deterministic 0..1 hash of a tile and a salt. */
function hash(x: number, z: number, salt: number): number {
  let h = (x * 374761393 + z * 668265263 + salt * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Low-poly trees and rocks on empty land: woods in patches from value noise,
 * plus the odd lone tree. Purely decorative; a tile is cleared as soon as a
 * road or building uses it.
 */
export class SceneryView {
  readonly group = new THREE.Group();
  private trunks: THREE.InstancedMesh;
  private crowns: THREE.InstancedMesh;
  private rocks: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor(private world: World) {
    const trunk = new THREE.CylinderGeometry(0.025, 0.035, 0.14, 5);
    trunk.translate(0, 0.07, 0);
    const crown = new THREE.ConeGeometry(0.13, 0.34, 6);
    crown.translate(0, 0.3, 0);
    const rock = new THREE.DodecahedronGeometry(0.07, 0);
    rock.translate(0, 0.03, 0);
    this.trunks = new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: 0x7a5a3c }), MAX_TREES);
    this.crowns = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial({ color: 0xffffff }), MAX_TREES);
    this.rocks = new THREE.InstancedMesh(rock, new THREE.MeshLambertMaterial({ color: 0xa3a39b, flatShading: true }), MAX_ROCKS);
    for (const m of [this.trunks, this.crowns, this.rocks]) {
      m.castShadow = true;
      m.receiveShadow = true;
      this.group.add(m);
    }
    this.rebuild();
  }

  /** Frost the treetops as snow settles: 0..1. */
  setSnow(cover: number): void {
    (this.crowns.material as THREE.MeshLambertMaterial).emissive.setScalar(cover * 0.45);
  }

  rebuild(): void {
    const g = this.world.grid;
    const seed = this.world.seed;
    const d = this.dummy;
    let trees = 0;
    let rocks = 0;
    for (let z = 0; z < g.height; z++) {
      for (let x = 0; x < g.width; x++) {
        if (g.get(x, z) !== Tile.Empty || this.world.buildings.at(x, z)) continue;
        const woods = valueNoise(x, z, seed + 7, 7);
        // Dense in the woods, the odd lone tree elsewhere.
        let count = woods > 0.7 ? 2 + Math.floor(hash(x, z, 1) * 2) : woods > 0.62 ? 1 : hash(x, z, 2) < 0.03 ? 1 : 0;
        // Keep buildable land mostly open so the city stays readable.
        if (count > 0 && g.isUnlocked(x, z) && hash(x, z, 9) < 0.5) count = Math.min(count, 1) * (hash(x, z, 11) < 0.5 ? 1 : 0);
        const c = tileCenter(g, x, z);
        for (let k = 0; k < count && trees < MAX_TREES; k++) {
          const ox = (hash(x, z, 10 + k) - 0.5) * 0.75;
          const oz = (hash(x, z, 20 + k) - 0.5) * 0.75;
          const s = 0.7 + hash(x, z, 30 + k) * 0.6;
          d.position.set(c.x + ox, 0, c.z + oz);
          d.rotation.set(0, hash(x, z, 40 + k) * Math.PI * 2, 0);
          d.scale.set(s, s * (0.85 + hash(x, z, 50 + k) * 0.4), s);
          d.updateMatrix();
          this.trunks.setMatrixAt(trees, d.matrix);
          this.crowns.setMatrixAt(trees, d.matrix);
          // Greens from olive to deep pine.
          this.color.setHSL(0.27 + hash(x, z, 60 + k) * 0.08, 0.42, 0.3 + hash(x, z, 70 + k) * 0.1);
          this.crowns.setColorAt(trees, this.color);
          trees++;
        }
        if (hash(x, z, 3) < 0.025 && rocks < MAX_ROCKS) {
          const s = 0.6 + hash(x, z, 4) * 0.9;
          d.position.set(c.x + (hash(x, z, 5) - 0.5) * 0.6, 0, c.z + (hash(x, z, 6) - 0.5) * 0.6);
          d.rotation.set(hash(x, z, 7) * 3, hash(x, z, 8) * 3, 0);
          d.scale.set(s * 1.3, s * 0.8, s);
          d.updateMatrix();
          this.rocks.setMatrixAt(rocks++, d.matrix);
        }
      }
    }
    this.trunks.count = trees;
    this.crowns.count = trees;
    this.rocks.count = rocks;
    this.trunks.instanceMatrix.needsUpdate = true;
    this.crowns.instanceMatrix.needsUpdate = true;
    if (this.crowns.instanceColor) this.crowns.instanceColor.needsUpdate = true;
    this.rocks.instanceMatrix.needsUpdate = true;
  }
}
