import * as THREE from 'three';
import { E, Grid, N, S, tileCenter, W } from '../sim/grid';

const CAP = 700;
/** Tiles per second at 1× speed. */
const WALK_SPEED = 0.22;
const CLOTHES = [0xe63946, 0x457b9d, 0x2a9d8f, 0xf4a261, 0x6d597a, 0x264653, 0xe9c46a, 0xf1faee, 0x1d3557];

interface Walker {
  x: number;
  z: number;
  /** Walking along z (north/south) or x. */
  alongZ: boolean;
  /** Which kerb: -1 or 1 across the road. */
  side: number;
  /** +1 or -1 along the axis. */
  dir: number;
  /** 0..1 through the current tile. */
  t: number;
  speed: number;
  phase: number;
}

/** Cosmetic walkers on the sidewalks: more by day and in bigger cities. */
export class PedestrianView {
  readonly group = new THREE.Group();
  private bodies: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private walkers: Walker[] = [];
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();
  private roads: number[] = [];

  constructor(private grid: Grid) {
    const body = new THREE.CylinderGeometry(0.026, 0.032, 0.1, 6);
    body.translate(0, 0.05 + 0.025, 0);
    const head = new THREE.SphereGeometry(0.025, 7, 5);
    head.translate(0, 0.15, 0);
    this.bodies = new THREE.InstancedMesh(body, new THREE.MeshLambertMaterial({ color: 0xffffff }), CAP);
    this.heads = new THREE.InstancedMesh(head, new THREE.MeshLambertMaterial({ color: 0xf1c27d }), CAP);
    for (const m of [this.bodies, this.heads]) {
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
    }
    for (let i = 0; i < CAP; i++) this.bodies.setColorAt(i, this.color.set(CLOTHES[i % CLOTHES.length]));
    const skin = [0xf1c27d, 0xe0ac69, 0x8d5524, 0xc68642, 0xffdbac];
    for (let i = 0; i < CAP; i++) this.heads.setColorAt(i, this.color.set(skin[(i * 7) % skin.length]));
  }

  /** Call when roads change: walkers only start on straight road tiles. */
  rebuild(): void {
    const g = this.grid;
    this.roads = [];
    for (let i = 0; i < g.width * g.height; i++) {
      const x = g.xOf(i);
      const z = g.zOf(i);
      if (g.isRoad(x, z) && g.roadNeighborCount(x, z) <= 2) this.roads.push(i);
    }
    // Drop walkers whose tile is gone.
    this.walkers = this.walkers.filter((w) => g.isRoad(w.x, w.z));
  }

  /** `target` walkers wanted; `dt` already scaled by game speed. */
  update(dt: number, target: number): void {
    const want = Math.min(CAP, Math.round(target), this.roads.length * 2);
    while (this.walkers.length < want) {
      const w = this.spawn();
      if (!w) break;
      this.walkers.push(w);
    }
    if (this.walkers.length > want) this.walkers.length = want;
    const d = this.dummy;
    for (let i = 0; i < this.walkers.length; i++) {
      const w = this.walkers[i];
      w.t += dt * w.speed;
      w.phase += dt * 9;
      if (w.t >= 1) this.advance(w);
      const c = tileCenter(this.grid, w.x, w.z);
      const along = (w.t - 0.5) * w.dir;
      const px = w.alongZ ? c.x + w.side * 0.43 : c.x + along;
      const pz = w.alongZ ? c.z + along : c.z + w.side * 0.43;
      // A little bob as they walk.
      d.position.set(px, Math.abs(Math.sin(w.phase)) * 0.008, pz);
      d.rotation.set(0, w.alongZ ? (w.dir > 0 ? 0 : Math.PI) : w.dir > 0 ? Math.PI / 2 : -Math.PI / 2, 0);
      d.updateMatrix();
      this.bodies.setMatrixAt(i, d.matrix);
      this.heads.setMatrixAt(i, d.matrix);
    }
    this.bodies.count = this.walkers.length;
    this.heads.count = this.walkers.length;
    this.bodies.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
  }

  private spawn(): Walker | null {
    if (this.roads.length === 0) return null;
    const t = this.roads[Math.floor(Math.random() * this.roads.length)];
    const x = this.grid.xOf(t);
    const z = this.grid.zOf(t);
    const mask = this.grid.roadMask(x, z);
    const alongZ = (mask & ((1 << N) | (1 << S))) !== 0 || !(mask & ((1 << E) | (1 << W)));
    return { x, z, alongZ, side: Math.random() < 0.5 ? -1 : 1, dir: Math.random() < 0.5 ? -1 : 1, t: Math.random(), speed: WALK_SPEED * (0.7 + Math.random() * 0.6), phase: Math.random() * 6 };
  }

  /** Step onto the next tile along the street, or turn back at the end of it. */
  private advance(w: Walker): void {
    w.t -= 1;
    const nx = w.alongZ ? w.x : w.x + w.dir;
    const nz = w.alongZ ? w.z + w.dir : w.z;
    if (this.grid.isRoad(nx, nz)) {
      w.x = nx;
      w.z = nz;
      // At a corner or junction, sometimes turn onto the cross street.
      const mask = this.grid.roadMask(nx, nz);
      const crossBits = w.alongZ ? (1 << E) | (1 << W) : (1 << N) | (1 << S);
      const straight = w.alongZ ? (1 << N) | (1 << S) : (1 << E) | (1 << W);
      if (mask & crossBits && (!(mask & straight) || Math.random() < 0.3)) {
        w.alongZ = !w.alongZ;
        const options = [-1, 1].filter((s) => mask & (w.alongZ ? (s < 0 ? 1 << N : 1 << S) : s < 0 ? 1 << W : 1 << E));
        w.dir = options.length ? options[Math.floor(Math.random() * options.length)] : 1;
      }
    } else {
      w.dir = -w.dir;
      w.side = -w.side;
    }
  }
}
