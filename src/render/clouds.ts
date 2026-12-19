import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const COUNT = 9;
const SPAN = 110;
const HEIGHT = 7;

/**
 * Clouds you never see, only their shadows drifting across the city. They
 * draw nothing in the main pass (no colour, no depth), so they can't block
 * the view, but they still cast into the sun's shadow map.
 */
export class CloudShadows {
  readonly group = new THREE.Group();
  private clouds: THREE.Mesh[] = [];
  private wind = new THREE.Vector2(0.55, 0.25);

  constructor() {
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    for (let i = 0; i < COUNT; i++) {
      const puffs: THREE.BufferGeometry[] = [];
      const n = 4 + Math.floor(Math.random() * 4);
      for (let k = 0; k < n; k++) {
        const r = 2 + Math.random() * 2.5;
        const g = new THREE.IcosahedronGeometry(r, 1);
        g.scale(1, 0.35, 1);
        g.translate((k - n / 2) * 2.4 + Math.random() * 1.5, Math.random() * 0.5, Math.random() * 3 - 1.5);
        puffs.push(g);
      }
      const geo = mergeGeometries(puffs)!;
      const cloud = new THREE.Mesh(geo, mat);
      cloud.castShadow = true;
      cloud.position.set(Math.random() * SPAN - SPAN / 2, HEIGHT + Math.random() * 2, Math.random() * SPAN - SPAN / 2);
      cloud.rotation.y = Math.random() * Math.PI;
      this.clouds.push(cloud);
      this.group.add(cloud);
    }
  }

  /** Drift with the wind; rain brings every cloud in, fair weather only some. */
  update(dt: number, rain: number): void {
    const speed = 1 + rain * 1.5;
    const show = Math.round(COUNT * (0.45 + rain * 0.55));
    this.clouds.forEach((c, i) => {
      c.visible = i < show;
      c.position.x += this.wind.x * dt * speed;
      c.position.z += this.wind.y * dt * speed;
      if (c.position.x > SPAN / 2) c.position.x -= SPAN;
      if (c.position.z > SPAN / 2) c.position.z -= SPAN;
    });
  }
}
