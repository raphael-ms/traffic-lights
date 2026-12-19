import * as THREE from 'three';
import { E, Grid, N, S, W, tileCenter } from '../sim/grid';
import { radialTexture } from './sky';

const CAP = 2400;
const POLE_H = 0.42;
/** Lamp colour by day (unlit glass) and its HDR glow at night, which the bloom pass picks up. */
const LAMP_DAY = new THREE.Color(0xd9dde2);
const LAMP_NIGHT = new THREE.Color(3.2, 2.5, 1.4);
const POOL = new THREE.Color(1, 0.78, 0.45);

/** Which straight road tiles get a lamp post, and on which side. Exported for tests. */
export function lampSpots(grid: Grid): { x: number; z: number; side: 1 | -1; alongZ: boolean }[] {
  const out: { x: number; z: number; side: 1 | -1; alongZ: boolean }[] = [];
  for (let z = 0; z < grid.height; z++) {
    for (let x = 0; x < grid.width; x++) {
      if (!grid.isRoad(x, z) || (x + z) % 2 !== 0) continue;
      if (grid.roadNeighborCount(x, z) > 2) continue;
      const mask = grid.roadMask(x, z);
      // Straight pieces only: N/S or E/W links, never a corner.
      const ns = (mask & ((1 << N) | (1 << S))) !== 0;
      const ew = (mask & ((1 << E) | (1 << W))) !== 0;
      if (ns === ew) continue;
      const alongZ = ns;
      // Alternate sides down the street for an even spread of light.
      const side: 1 | -1 = (alongZ ? z : x) % 4 === 0 ? 1 : -1;
      out.push({ x, z, side, alongZ });
    }
  }
  return out;
}

/** Lamp posts along straight streets that light up at night. */
export class StreetlightView {
  readonly group = new THREE.Group();
  private poles: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private pools: THREE.InstancedMesh;
  private headMat = new THREE.MeshBasicMaterial({ color: LAMP_DAY.clone() });
  private poolMat: THREE.MeshBasicMaterial;
  private dummy = new THREE.Object3D();

  constructor(private grid: Grid) {
    const pole = new THREE.CylinderGeometry(0.014, 0.02, POLE_H, 5);
    pole.translate(0, POLE_H / 2, 0);
    // The arm reaches over the road from the top of the post.
    const arm = new THREE.BoxGeometry(0.16, 0.014, 0.014);
    arm.translate(-0.08, POLE_H, 0);
    const poleGeo = mergeTwo(pole, arm);
    this.poles = inst(poleGeo, new THREE.MeshLambertMaterial({ color: 0x4a5059 }), true);
    const head = new THREE.BoxGeometry(0.07, 0.022, 0.04);
    head.translate(-0.15, POLE_H - 0.014, 0);
    this.heads = inst(head, this.headMat, false);
    this.poolMat = new THREE.MeshBasicMaterial({
      map: radialTexture(),
      color: POOL,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const pool = new THREE.PlaneGeometry(1, 1);
    pool.rotateX(-Math.PI / 2);
    this.pools = inst(pool, this.poolMat, false);
    this.pools.receiveShadow = false;
    this.pools.renderOrder = 2;
    this.group.add(this.poles, this.heads, this.pools);
  }

  rebuild(): void {
    const d = this.dummy;
    let n = 0;
    for (const s of lampSpots(this.grid)) {
      if (n >= CAP) break;
      const c = tileCenter(this.grid, s.x, s.z);
      // Post on the curb, arm pointing over the road.
      const ox = s.alongZ ? s.side * 0.47 : 0;
      const oz = s.alongZ ? 0 : s.side * 0.47;
      const rot = s.alongZ ? (s.side > 0 ? 0 : Math.PI) : s.side > 0 ? -Math.PI / 2 : Math.PI / 2;
      d.position.set(c.x + ox, 0, c.z + oz);
      d.rotation.set(0, rot, 0);
      d.scale.set(1, 1, 1);
      d.updateMatrix();
      this.poles.setMatrixAt(n, d.matrix);
      this.heads.setMatrixAt(n, d.matrix);
      d.position.set(c.x + ox * 0.55, 0.026, c.z + oz * 0.55);
      d.rotation.set(0, 0, 0);
      d.scale.set(1.25, 1, 1.25);
      d.updateMatrix();
      this.pools.setMatrixAt(n, d.matrix);
      n++;
    }
    for (const m of [this.poles, this.heads, this.pools]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  /** `night` 0..1 lights the lamps; they switch on a little before full dark. */
  setNight(night: number): void {
    const on = Math.min(1, Math.max(0, (night - 0.25) / 0.45));
    this.headMat.color.copy(LAMP_DAY).lerp(LAMP_NIGHT, on);
    this.poolMat.opacity = on * 0.5;
    this.pools.visible = on > 0.01;
  }
}

function inst(geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(geo, mat, CAP);
  m.count = 0;
  m.castShadow = shadow;
  m.frustumCulled = false;
  return m;
}

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry): THREE.BufferGeometry {
  const pa = a.toNonIndexed();
  const pb = b.toNonIndexed();
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const x = pa.getAttribute(name).array as Float32Array;
    const y = pb.getAttribute(name).array as Float32Array;
    const arr = new Float32Array(x.length + y.length);
    arr.set(x);
    arr.set(y, x.length);
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  return out;
}
