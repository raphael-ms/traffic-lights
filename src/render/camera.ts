import * as THREE from 'three';
import { MapControls } from 'three/examples/jsm/controls/MapControls.js';

/**
 * RTS-style camera: right-drag pans, middle-drag rotates, wheel zooms,
 * WASD/arrow keys pan. Left mouse is left free for build tools.
 * On touch screens two fingers pinch-zoom and pan; one finger pans only while
 * inspecting (see setOneFingerPan), so build tools can use it for dragging.
 */
export function createCameraControls(camera: THREE.PerspectiveCamera, dom: HTMLElement): TickingControls {
  const controls = new MapControls(camera, dom);
  controls.mouseButtons = {
    LEFT: null as unknown as THREE.MOUSE,
    MIDDLE: THREE.MOUSE.ROTATE,
    RIGHT: THREE.MOUSE.PAN,
  };
  controls.enableDamping = true;
  controls.dampingFactor = 0.12;
  controls.screenSpacePanning = false;
  controls.minDistance = 6;
  controls.maxDistance = 90;
  controls.maxPolarAngle = Math.PI * 0.42;
  controls.minPolarAngle = Math.PI * 0.12;
  controls.target.set(0, 0, 0);
  controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };

  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    keys.add(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const move = new THREE.Vector3();
  (controls as MapControls & { tick: (dt: number) => void }).tick = (dt: number) => {
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    right.crossVectors(forward, camera.up).normalize();
    move.set(0, 0, 0);
    if (keys.has('w') || keys.has('arrowup')) move.add(forward);
    if (keys.has('s') || keys.has('arrowdown')) move.sub(forward);
    if (keys.has('d') || keys.has('arrowright')) move.add(right);
    if (keys.has('a') || keys.has('arrowleft')) move.sub(right);
    if (move.lengthSq() > 0) {
      const dist = camera.position.distanceTo(controls.target);
      move.normalize().multiplyScalar(dt * dist * 0.9);
      camera.position.add(move);
      controls.target.add(move);
    }
    controls.update();
  };
  (controls as TickingControls).setOneFingerPan = (on: boolean) => {
    // A null gesture makes OrbitControls ignore single-finger touches.
    controls.touches.ONE = on ? THREE.TOUCH.PAN : (null as unknown as THREE.TOUCH);
  };
  return controls as TickingControls;
}

export type TickingControls = MapControls & { tick: (dt: number) => void; setOneFingerPan: (on: boolean) => void };
