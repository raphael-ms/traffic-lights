import * as THREE from 'three';
import { Vehicle } from '../sim/vehicle';
import { radialTexture } from './sky';

const CAP = 4000;
const HEAD_DAY = new THREE.Color(0xfff4d6);
const HEAD_NIGHT = new THREE.Color(3.4, 3.1, 2.4);
const TAIL_DAY = new THREE.Color(0x7a1f1f);
const TAIL_NIGHT = new THREE.Color(1.6, 0.12, 0.08);
const BRAKE = new THREE.Color(3.2, 0.25, 0.15);

interface Shape {
  /** Body height. */
  bodyH: number;
  cabinH: number;
  /** Cabin length as a share of the vehicle. */
  cabinL: number;
  /** Cabin offset along the vehicle (negative is towards the back). */
  back: number;
  /** Cabin colour; undefined paints it like the body (vans). */
  cabin?: number;
}

const GLASS = 0x2b3440;
const SEDAN: Shape = { bodyH: 0.075, cabinH: 0.06, cabinL: 0.5, back: -0.03, cabin: GLASS };
const CAR_SHAPES: Shape[] = [
  SEDAN,
  SEDAN,
  // Hatchback: short cabin at the back.
  { bodyH: 0.075, cabinH: 0.065, cabinL: 0.42, back: -0.06, cabin: GLASS },
  // Van: tall body-coloured box most of the way back.
  { bodyH: 0.08, cabinH: 0.1, cabinL: 0.72, back: -0.035 },
  // Sports car: low, with a small cockpit.
  { bodyH: 0.055, cabinH: 0.045, cabinL: 0.38, back: -0.02, cabin: GLASS },
  // Pickup: cab forward, open bed behind.
  { bodyH: 0.08, cabinH: 0.065, cabinL: 0.36, back: 0.05, cabin: GLASS },
];
const BUS_SHAPE: Shape = { bodyH: 0.16, cabinH: 0.03, cabinL: 0.88, back: 0, cabin: 0xf1faee };
const AMBULANCE_SHAPE: Shape = { bodyH: 0.075, cabinH: 0.06, cabinL: 0.66, back: -0.04, cabin: 0xd62828 };

/** Instanced low-poly vehicles: a body and a cabin per car. */
export class VehicleView {
  readonly group = new THREE.Group();
  private bodies: THREE.InstancedMesh;
  private cabins: THREE.InstancedMesh;
  private markers: THREE.InstancedMesh;
  private wheels: THREE.InstancedMesh;
  private heads: THREE.InstancedMesh;
  private tails: THREE.InstancedMesh;
  private beams: THREE.InstancedMesh;
  private beamMat: THREE.MeshBasicMaterial;
  private night = 0;
  private headColor = new THREE.Color();
  private tailColor = new THREE.Color();
  private dummy = new THREE.Object3D();
  private color = new THREE.Color();

  constructor() {
    const body = new THREE.BoxGeometry(1, 1, 1);
    body.translate(0, 0.5, 0);
    this.bodies = new THREE.InstancedMesh(body, new THREE.MeshLambertMaterial({ color: 0xffffff }), CAP);
    this.cabins = new THREE.InstancedMesh(body, new THREE.MeshLambertMaterial({ color: 0xffffff }), CAP);
    const marker = new THREE.BoxGeometry(1, 1, 1);
    this.markers = new THREE.InstancedMesh(marker, new THREE.MeshBasicMaterial({ color: 0xffffff }), CAP);
    // Dark wheel blocks under each side, and small lamp boxes front and back.
    this.wheels = new THREE.InstancedMesh(body, new THREE.MeshLambertMaterial({ color: 0x1b1f24 }), CAP * 2);
    const lamp = new THREE.BoxGeometry(1, 1, 1);
    this.heads = new THREE.InstancedMesh(lamp, new THREE.MeshBasicMaterial({ color: 0xffffff }), CAP * 2);
    this.tails = new THREE.InstancedMesh(lamp, new THREE.MeshBasicMaterial({ color: 0xffffff }), CAP * 2);
    this.beamMat = new THREE.MeshBasicMaterial({
      map: radialTexture(),
      color: 0xfff1c9,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.PlaneGeometry(1, 1);
    beam.rotateX(-Math.PI / 2);
    this.beams = new THREE.InstancedMesh(beam, this.beamMat, CAP);
    this.beams.renderOrder = 3;
    for (const m of [this.bodies, this.cabins, this.markers, this.wheels, this.heads, this.tails, this.beams]) {
      m.count = 0;
      m.castShadow = m === this.bodies || m === this.cabins;
      m.frustumCulled = false;
      this.group.add(m);
    }
    // Make sure instance colours exist before the first frame.
    this.heads.setColorAt(0, HEAD_DAY);
    this.tails.setColorAt(0, TAIL_DAY);
  }

  /** 0 by day to 1 at night: headlights and beams come on. */
  setNight(n: number): void {
    this.night = Math.min(1, Math.max(0, (n - 0.2) / 0.5));
    this.beamMat.opacity = this.night * 0.38;
    this.beams.visible = this.night > 0.01;
  }

  update(vehicles: Vehicle[]): void {
    const d = this.dummy;
    const n = Math.min(vehicles.length, CAP);
    let nm = 0;
    for (let i = 0; i < n; i++) {
      const v = vehicles[i];
      const isBus = v.kind === 'bus';
      const amb = v.kind === 'ambulance';
      // Private cars come in a few shapes, picked by id so a car keeps its look.
      const shape = v.kind === 'car' ? CAR_SHAPES[v.id % CAR_SHAPES.length] : isBus ? BUS_SHAPE : amb ? AMBULANCE_SHAPE : SEDAN;
      const w = isBus ? 0.2 : 0.16;
      d.position.set(v.x, 0.035, v.z);
      d.rotation.set(0, v.heading, 0);
      d.scale.set(w, shape.bodyH, v.length * 0.92);
      d.updateMatrix();
      this.bodies.setMatrixAt(i, d.matrix);
      this.bodies.setColorAt(i, this.color.set(v.color));
      // Cabin: a box on top, set back by the shape's offset.
      const back = shape.back;
      d.position.set(v.x + Math.sin(v.heading) * back, 0.035 + shape.bodyH, v.z + Math.cos(v.heading) * back);
      d.scale.set(w * 0.86, shape.cabinH, v.length * shape.cabinL);
      d.updateMatrix();
      this.cabins.setMatrixAt(i, d.matrix);
      this.cabins.setColorAt(i, this.color.set(shape.cabin ?? v.color));
      const sin = Math.sin(v.heading);
      const cos = Math.cos(v.heading);
      const half = v.length * 0.46;
      // Wheels: one long dark block per side, peeking out under the body.
      for (const side of [-1, 1]) {
        const ox = cos * side * w * 0.42;
        const oz = -sin * side * w * 0.42;
        d.position.set(v.x + ox, 0.012, v.z + oz);
        d.scale.set(w * 0.22, 0.05, v.length * 0.72);
        d.updateMatrix();
        this.wheels.setMatrixAt(i * 2 + (side > 0 ? 1 : 0), d.matrix);
      }
      // Lamps at the front and back corners. Taillights flare when braking.
      const braking = v.v < v.maxSpeed * 0.25 && v.dwell <= 0;
      this.headColor.copy(HEAD_DAY).lerp(HEAD_NIGHT, this.night);
      this.tailColor.copy(TAIL_DAY).lerp(TAIL_NIGHT, this.night);
      if (braking) this.tailColor.copy(BRAKE);
      const lampY = isBus ? 0.06 : 0.05;
      for (const side of [-1, 1]) {
        const ox = cos * side * w * 0.32;
        const oz = -sin * side * w * 0.32;
        const k = i * 2 + (side > 0 ? 1 : 0);
        d.position.set(v.x + ox + sin * half, lampY, v.z + oz + cos * half);
        d.scale.set(w * 0.22, 0.022, 0.02);
        d.updateMatrix();
        this.heads.setMatrixAt(k, d.matrix);
        this.heads.setColorAt(k, this.headColor);
        d.position.set(v.x + ox - sin * half, lampY, v.z + oz - cos * half);
        d.updateMatrix();
        this.tails.setMatrixAt(k, d.matrix);
        this.tails.setColorAt(k, this.tailColor);
      }
      if (this.night > 0.01) {
        // A soft pool of light on the road ahead.
        d.position.set(v.x + sin * (half + 0.28), 0.03, v.z + cos * (half + 0.28));
        d.scale.set(0.34, 1, 0.62);
        d.updateMatrix();
        this.beams.setMatrixAt(i, d.matrix);
      }
      if (v.kind === 'ambulance') {
        // Light bar: red and blue swap a few times a second. HDR colours so they bloom at night.
        const flip = Math.floor(performance.now() / 160) % 2 === 0;
        for (const side of [-1, 1]) {
          const red = (side < 0) === flip;
          d.position.set(v.x + cos * side * 0.035 + sin * 0.04, 0.18, v.z - sin * side * 0.035 + cos * 0.04);
          d.scale.set(0.05, 0.03, 0.05);
          d.updateMatrix();
          this.markers.setMatrixAt(nm, d.matrix);
          this.markers.setColorAt(nm++, red ? this.color.setRGB(2.6, 0.15, 0.1) : this.color.setRGB(0.15, 0.45, 2.8));
        }
      } else if (v.kind === 'taxi' || v.kind === 'rideshare') {
        // Roof sign: white for taxis, glowing purple for ride-hail.
        d.position.set(v.x + Math.sin(v.heading) * back, 0.155, v.z + Math.cos(v.heading) * back);
        d.scale.set(0.07, 0.03, 0.04);
        d.updateMatrix();
        this.markers.setMatrixAt(nm, d.matrix);
        this.markers.setColorAt(nm++, this.color.set(v.kind === 'taxi' ? 0xffffff : 0xb15cff));
      }
    }
    this.bodies.count = n;
    this.cabins.count = n;
    this.markers.count = nm;
    this.wheels.count = n * 2;
    this.heads.count = n * 2;
    this.tails.count = n * 2;
    this.beams.count = this.night > 0.01 ? n : 0;
    for (const m of [this.bodies, this.cabins, this.markers, this.wheels, this.heads, this.tails, this.beams]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
}
