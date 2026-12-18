import * as THREE from 'three';

const DROPS = 2400;
const BOX = 36;
const TOP = 16;

/** Falling rain streaks in a box that follows the camera target. */
export class RainView {
  readonly group = new THREE.Group();
  private lines: THREE.LineSegments;
  private pos: Float32Array;
  private speed: Float32Array;
  private material: THREE.LineBasicMaterial;

  constructor() {
    this.pos = new Float32Array(DROPS * 6);
    this.speed = new Float32Array(DROPS);
    for (let i = 0; i < DROPS; i++) {
      const x = (Math.random() - 0.5) * BOX;
      const y = Math.random() * TOP;
      const z = (Math.random() - 0.5) * BOX;
      this.setDrop(i, x, y, z);
      this.speed[i] = 14 + Math.random() * 6;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.material = new THREE.LineBasicMaterial({ color: 0xc9d6e3, transparent: true, opacity: 0, depthWrite: false });
    this.lines = new THREE.LineSegments(geo, this.material);
    this.lines.frustumCulled = false;
    this.group.add(this.lines);
    this.group.visible = false;
  }

  private setDrop(i: number, x: number, y: number, z: number): void {
    const p = this.pos;
    const o = i * 6;
    // Slightly slanted streak, as if blown by a light wind.
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = z;
    p[o + 3] = x + 0.06;
    p[o + 4] = y + 0.45;
    p[o + 5] = z + 0.03;
  }

  update(dt: number, intensity: number, center: THREE.Vector3): void {
    this.group.visible = intensity > 0.01;
    if (!this.group.visible) return;
    this.material.opacity = 0.55 * intensity;
    this.group.position.set(center.x, 0, center.z);
    const p = this.pos;
    // Fewer drops in a light drizzle: hide the extras below ground.
    const active = Math.floor(DROPS * intensity);
    for (let i = 0; i < DROPS; i++) {
      const o = i * 6;
      if (i >= active) {
        p[o + 1] = p[o + 4] = -5;
        continue;
      }
      let y = p[o + 1] - this.speed[i] * dt;
      let x = p[o] - 0.06 * this.speed[i] * dt * 0.13;
      let z = p[o + 2];
      if (y < 0) {
        y += TOP;
        x = (Math.random() - 0.5) * BOX;
        z = (Math.random() - 0.5) * BOX;
      }
      this.setDrop(i, x, y, z);
    }
    (this.lines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }
}
