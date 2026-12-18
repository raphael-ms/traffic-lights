import * as THREE from 'three';
import { tileCenter } from '../sim/grid';
import { Los, levelOfService } from '../sim/los';
import { World } from '../sim/world';

export const LOS_COLORS: Record<Los, string> = {
  A: '#1e8e4e',
  B: '#6abf4b',
  C: '#e0b000',
  D: '#f08a24',
  E: '#e5533d',
  F: '#9b1c1c',
};

function badgeTexture(g: Los): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = LOS_COLORS[g];
  ctx.beginPath();
  ctx.arc(32, 32, 29, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 36px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(g, 32, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Floating A–F badges over junctions, shown with the traffic overlay. */
export class LosBadgeView {
  readonly group = new THREE.Group();
  private materials = new Map<Los, THREE.SpriteMaterial>();
  private pool: THREE.Sprite[] = [];

  constructor(private world: World) {
    for (const g of ['A', 'B', 'C', 'D', 'E', 'F'] as Los[]) {
      this.materials.set(g, new THREE.SpriteMaterial({ map: badgeTexture(g), depthTest: false, transparent: true }));
    }
    this.group.visible = false;
  }

  setVisible(v: boolean): void {
    this.group.visible = v;
  }

  update(delays: Map<number, number>): void {
    if (!this.group.visible) return;
    const g = this.world.grid;
    let n = 0;
    for (const [tile, delay] of delays) {
      const x = g.xOf(tile);
      const z = g.zOf(tile);
      if (!this.world.isJunction(x, z)) continue;
      let s = this.pool[n];
      if (!s) {
        s = new THREE.Sprite();
        s.scale.set(0.42, 0.42, 1);
        s.renderOrder = 10;
        this.pool.push(s);
        this.group.add(s);
      }
      s.material = this.materials.get(levelOfService(delay))!;
      const c = tileCenter(g, x, z);
      s.position.set(c.x, 0.55, c.z);
      s.visible = true;
      n++;
    }
    for (let i = n; i < this.pool.length; i++) this.pool[i].visible = false;
  }
}
