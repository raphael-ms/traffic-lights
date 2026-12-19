import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const QUALITY_KEY = 'traffic-lights:quality';
export type Quality = 'high' | 'low';

function readQuality(): Quality {
  try {
    const q = localStorage.getItem(QUALITY_KEY);
    if (q === 'high' || q === 'low') return q;
  } catch {
    /* default below */
  }
  // Phones and small screens start on low to save battery.
  return window.matchMedia?.('(pointer: coarse)').matches ? 'low' : 'high';
}

export interface View {
  scene: THREE.Scene;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  start(): void;
  onFrame(cb: (dt: number) => void): void;
  /** Glow around bright lights, 0 (off) to 1; only lights brighter than white bloom. */
  setBloom(strength: number): void;
  quality: Quality;
  setQuality(q: Quality): void;
  /** A PNG of the next rendered frame. */
  capture(): Promise<Blob | null>;
}

export function createRenderer(container: HTMLElement): View {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcfe3ef);
  scene.fog = new THREE.Fog(0xcfe3ef, 80, 220);

  const camera = new THREE.PerspectiveCamera(45, container.clientWidth / container.clientHeight, 0.1, 500);
  camera.position.set(30, 35, 30);
  camera.lookAt(0, 0, 0);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x8fae7a, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(40, 60, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = 60;
  sun.shadow.camera.left = -s;
  sun.shadow.camera.right = s;
  sun.shadow.camera.top = s;
  sun.shadow.camera.bottom = -s;
  scene.add(sun);

  // Bloom: render into an HDR target so lamps brighter than white spill light.
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0, 0.55, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  let bloomStrength = 0;
  let quality = readQuality();
  const size = () => {
    const ratio = quality === 'high' ? Math.min(window.devicePixelRatio, 2) : Math.min(window.devicePixelRatio, 1);
    renderer.setPixelRatio(ratio);
    renderer.setSize(container.clientWidth, container.clientHeight);
    composer.setPixelRatio(ratio);
    composer.setSize(container.clientWidth, container.clientHeight);
    // Bloom at half resolution is plenty for soft glows.
    bloom.setSize(container.clientWidth / 2, container.clientHeight / 2);
    renderer.shadowMap.enabled = true;
    sun.shadow.mapSize.setScalar(quality === 'high' ? 2048 : 1024);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
  };
  size();

  const frameCallbacks: Array<(dt: number) => void> = [];
  /** Waiting for a screenshot: the canvas is read right after the next render. */
  let captures: Array<(b: Blob | null) => void> = [];
  const timer = new THREE.Timer();

  window.addEventListener('resize', () => {
    camera.aspect = container.clientWidth / container.clientHeight;
    camera.updateProjectionMatrix();
    size();
  });

  return {
    scene,
    sun,
    hemi,
    camera,
    renderer,
    get quality() {
      return quality;
    },
    setQuality(q) {
      quality = q;
      try {
        localStorage.setItem(QUALITY_KEY, q);
      } catch {
        /* keep for this session */
      }
      size();
    },
    capture() {
      return new Promise((resolve) => captures.push(resolve));
    },
    setBloom(strength) {
      bloomStrength = quality === 'high' ? strength : 0;
      bloom.strength = bloomStrength * 0.9;
    },
    onFrame(cb) {
      frameCallbacks.push(cb);
    },
    start() {
      renderer.setAnimationLoop(() => {
        timer.update();
        const dt = Math.min(timer.getDelta(), 0.1);
        for (const cb of frameCallbacks) cb(dt);
        if (bloomStrength > 0.02) composer.render(dt);
        else renderer.render(scene, camera);
        if (captures.length > 0) {
          const waiting = captures;
          captures = [];
          renderer.domElement.toBlob((b) => waiting.forEach((w) => w(b)), 'image/png');
        }
      });
    },
  };
}
