import * as THREE from 'three';

const FLOCK = 11;
const HEIGHT = 4.5;
const SPEED = 2.4;
/** Seconds between flocks, on average. */
const GAP = 35;

/** Offsets of a V formation: leader at the front, two trailing arms. */
export function formation(n: number, spacing = 0.45): { x: number; z: number }[] {
  const out = [{ x: 0, z: 0 }];
  for (let i = 1; i < n; i++) {
    const row = Math.ceil(i / 2);
    const side = i % 2 === 1 ? 1 : -1;
    out.push({ x: side * row * spacing, z: -row * spacing * 0.9 });
  }
  return out;
}

/**
 * Now and then a V of birds crosses the sky in fair daytime weather. Each
 * bird is two flapping wing triangles; the flock flies a straight line over
 * the city and is hidden between passes.
 */
export class Birds {
  readonly group = new THREE.Group();
  private birds: { wings: THREE.Mesh[]; phase: number }[] = [];
  private offsets = formation(FLOCK);
  private wait = 8;
  private flying = false;
  private dir = new THREE.Vector3();
  private t = 0;

  constructor(private span = 60) {
    const wing = new THREE.BufferGeometry();
    // One wing: a thin triangle from the body out to the tip.
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.06, 0, 0, -0.06, 0.22, 0, -0.04], 3));
    wing.computeVertexNormals();
    const mat = new THREE.MeshBasicMaterial({ color: 0x2b2d35, side: THREE.DoubleSide });
    for (let i = 0; i < FLOCK; i++) {
      const bird = new THREE.Group();
      const left = new THREE.Mesh(wing, mat);
      const right = new THREE.Mesh(wing, mat);
      right.scale.x = -1;
      bird.add(left, right);
      this.group.add(bird);
      this.birds.push({ wings: [left, right], phase: Math.random() * Math.PI * 2 });
    }
    this.group.visible = false;
  }

  private launch(): void {
    const angle = Math.random() * Math.PI * 2;
    this.dir.set(Math.sin(angle), 0, Math.cos(angle));
    // Start off one edge, aimed across the city through a point near the middle.
    const across = new THREE.Vector3(-this.dir.z, 0, this.dir.x).multiplyScalar((Math.random() - 0.5) * this.span * 0.5);
    this.group.position.copy(this.dir).multiplyScalar(-this.span).add(across);
    this.group.position.y = HEIGHT + Math.random() * 1.5;
    this.group.rotation.y = angle;
    this.flying = true;
    this.group.visible = true;
  }

  /** `fair` is false at night or in rain: no new flocks set off then. */
  update(dt: number, fair: boolean): void {
    this.t += dt;
    if (!this.flying) {
      this.wait -= dt;
      if (this.wait <= 0 && fair) this.launch();
      return;
    }
    this.group.position.addScaledVector(this.dir, SPEED * dt);
    this.birds.forEach((b, i) => {
      const o = this.offsets[i];
      const bird = b.wings[0].parent!;
      bird.position.set(o.x, Math.sin(this.t * 1.3 + b.phase) * 0.06, o.z);
      const flap = Math.sin(this.t * 9 + b.phase) * 0.6;
      b.wings[0].rotation.z = flap;
      b.wings[1].rotation.z = -flap;
    });
    if (this.group.position.dot(this.dir) > this.span) {
      this.flying = false;
      this.group.visible = false;
      this.wait = GAP * (0.5 + Math.random());
    }
  }
}
