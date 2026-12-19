import * as THREE from 'three';
import { radialTexture } from './sky';

const MAX = 2400;
const SPARKS = 90;
const GRAVITY = 1.3;
const PALETTE = [0xff4d6d, 0xffd166, 0x06d6a0, 0x4cc9f0, 0xb5179e, 0xf8f9fa, 0xff9f1c];

interface Rocket {
  x: number;
  z: number;
  y: number;
  vy: number;
  /** Height at which it bursts. */
  top: number;
  color: THREE.Color;
  delay: number;
}

/**
 * Celebration fireworks: rockets climb over the city and burst into sparks
 * that fall and fade. Colours are brighter than white so they bloom at night.
 */
export class FireworksView {
  readonly group = new THREE.Group();
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private base = new Float32Array(MAX * 3);
  private geo = new THREE.BufferGeometry();
  private points: THREE.Points;
  private rockets: Rocket[] = [];
  private next = 0;
  /** Called when a rocket launches (`delay` 0) and when it bursts, with its world position. */
  onLaunch: (x: number, z: number) => void = () => {};
  onBurst: (x: number, y: number, z: number) => void = () => {};

  constructor() {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(
      this.geo,
      new THREE.PointsMaterial({
        size: 0.28,
        map: radialTexture(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    this.points.frustumCulled = false;
    this.group.add(this.points);
    this.points.visible = false;
  }

  get active(): boolean {
    return this.rockets.length > 0 || this.points.visible;
  }

  /** Launch `count` rockets around a point over a few seconds. */
  celebrate(center: THREE.Vector3, count = 8, spread = 7): void {
    for (let i = 0; i < count; i++) {
      this.rockets.push({
        x: center.x + (Math.random() - 0.5) * spread,
        z: center.z + (Math.random() - 0.5) * spread,
        y: 0,
        vy: 4.5 + Math.random() * 1.5,
        top: 2.4 + Math.random() * 1.8,
        color: new THREE.Color(PALETTE[Math.floor(Math.random() * PALETTE.length)]),
        delay: i * (0.25 + Math.random() * 0.35),
      });
    }
    this.points.visible = true;
  }

  update(dt: number): void {
    if (!this.active) return;
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      if (r.delay > 0) {
        r.delay -= dt;
        if (r.delay <= 0) this.onLaunch(r.x, r.z);
        continue;
      }
      r.y += r.vy * dt;
      // A short trail of fading sparks behind the rocket.
      this.spawn(r.x, r.y, r.z, (Math.random() - 0.5) * 0.3, -0.5, (Math.random() - 0.5) * 0.3, 0.35, 2, 1.6, 1);
      if (r.y >= r.top) {
        this.burst(r);
        this.rockets.splice(i, 1);
      }
    }
    let alive = 0;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      alive++;
      this.life[i] -= dt;
      const k = i * 3;
      this.vel[k + 1] -= GRAVITY * dt;
      // Air drag slows the sparks as they spread.
      this.vel[k] *= 1 - dt * 1.2;
      this.vel[k + 1] *= 1 - dt * 0.6;
      this.vel[k + 2] *= 1 - dt * 1.2;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += this.vel[k + 2] * dt;
      // Fade out, with a little twinkle near the end.
      const f = Math.max(0, Math.min(1, this.life[i])) * (this.life[i] < 0.5 && Math.random() < 0.3 ? 0.3 : 1);
      this.col[k] = this.base[k] * f;
      this.col[k + 1] = this.base[k + 1] * f;
      this.col[k + 2] = this.base[k + 2] * f;
      if (this.life[i] <= 0) this.pos[k + 1] = -100;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    if (alive === 0 && this.rockets.length === 0) this.points.visible = false;
  }

  private burst(r: Rocket): void {
    this.onBurst(r.x, r.y, r.z);
    const ring = Math.random() < 0.3;
    for (let s = 0; s < SPARKS; s++) {
      // Even directions on a sphere (or a flat ring for some rockets).
      const u = ring ? 0 : Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const rr = Math.sqrt(1 - u * u);
      const speed = 1.8 + Math.random() * 0.6;
      const c = r.color;
      this.spawn(r.x, r.y, r.z, Math.cos(a) * rr * speed, u * speed + 0.3, Math.sin(a) * rr * speed, 1.6 + Math.random() * 0.6, c.r * 2.4, c.g * 2.4, c.b * 2.4);
    }
  }

  private spawn(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, r: number, g: number, b: number): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    const k = i * 3;
    this.pos[k] = x;
    this.pos[k + 1] = y;
    this.pos[k + 2] = z;
    this.vel[k] = vx;
    this.vel[k + 1] = vy;
    this.vel[k + 2] = vz;
    this.base[k] = r;
    this.base[k + 1] = g;
    this.base[k + 2] = b;
    this.life[i] = life;
  }
}
