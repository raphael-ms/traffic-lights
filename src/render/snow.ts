import * as THREE from 'three';
import { radialTexture } from './sky';

const FLAKES = 2200;
const BOX = 36;
const TOP = 14;

/** Drifting snowflakes in a box that follows the camera target. */
export class SnowView {
  readonly group = new THREE.Group();
  private pos = new Float32Array(FLAKES * 3);
  private speed = new Float32Array(FLAKES);
  private sway = new Float32Array(FLAKES);
  private material: THREE.PointsMaterial;
  private geo = new THREE.BufferGeometry();
  private t = 0;

  constructor() {
    for (let i = 0; i < FLAKES; i++) {
      this.pos.set([(Math.random() - 0.5) * BOX, Math.random() * TOP, (Math.random() - 0.5) * BOX], i * 3);
      this.speed[i] = 1.2 + Math.random() * 1.2;
      this.sway[i] = Math.random() * Math.PI * 2;
    }
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.material = new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, map: radialTexture(), transparent: true, opacity: 0, depthWrite: false });
    const pts = new THREE.Points(this.geo, this.material);
    pts.frustumCulled = false;
    this.group.add(pts);
    this.group.visible = false;
  }

  update(dt: number, intensity: number, center: THREE.Vector3): void {
    this.group.visible = intensity > 0.01;
    if (!this.group.visible) return;
    this.t += dt;
    this.material.opacity = 0.9 * intensity;
    this.group.position.set(center.x, 0, center.z);
    const active = Math.floor(FLAKES * intensity);
    const p = this.pos;
    for (let i = 0; i < FLAKES; i++) {
      const o = i * 3;
      if (i >= active) {
        p[o + 1] = -5;
        continue;
      }
      let y = p[o + 1] - this.speed[i] * dt;
      if (y < 0) y += TOP;
      p[o + 1] = y;
      // Flakes flutter side to side as they fall, with a light breeze.
      p[o] += (Math.sin(this.t * 1.3 + this.sway[i]) * 0.35 + 0.25) * dt;
      p[o + 2] += Math.cos(this.t * 1.1 + this.sway[i]) * 0.25 * dt;
      if (p[o] > BOX / 2) p[o] -= BOX;
    }
    this.geo.attributes.position.needsUpdate = true;
  }
}
