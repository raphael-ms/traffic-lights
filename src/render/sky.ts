import * as THREE from 'three';

const RADIUS = 420;
const STARS = 900;

/**
 * A gradient sky dome that follows the camera, with stars and a moon that
 * fade in at night. The horizon colour matches the fog, so the ground blends
 * into the sky instead of meeting a flat backdrop.
 */
export class SkyView {
  readonly group = new THREE.Group();
  private uniforms = {
    top: { value: new THREE.Color(0x6fa8dc) },
    horizon: { value: new THREE.Color(0xcfe3ef) },
    glow: { value: new THREE.Color(0xffc285) },
    glowDir: { value: new THREE.Vector3(1, 0.2, 0) },
    glowAmount: { value: 0 },
  };
  private stars: THREE.Points;
  private starMat: THREE.PointsMaterial;
  private moon: THREE.Mesh;
  private moonMat: THREE.MeshBasicMaterial;
  private halo: THREE.Sprite;

  constructor() {
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(RADIUS, 32, 16),
      new THREE.ShaderMaterial({
        uniforms: this.uniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: /* glsl */ `
          varying vec3 vDir;
          void main() {
            vDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 top;
          uniform vec3 horizon;
          uniform vec3 glow;
          uniform vec3 glowDir;
          uniform float glowAmount;
          varying vec3 vDir;
          void main() {
            float h = clamp(vDir.y, 0.0, 1.0);
            vec3 c = mix(horizon, top, pow(h, 0.55));
            // Warm glow around the low sun at dusk and dawn.
            float g = pow(max(dot(normalize(vDir), normalize(glowDir)), 0.0), 6.0);
            c = mix(c, glow, g * glowAmount * (1.0 - h * 0.7));
            // Below the horizon fade into the fog colour.
            c = mix(c, horizon, smoothstep(0.0, -0.08, vDir.y));
            gl_FragColor = vec4(c, 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.group.add(dome);

    const pos = new Float32Array(STARS * 3);
    for (let i = 0; i < STARS; i++) {
      // Upper hemisphere, denser towards the zenith.
      const u = Math.random();
      const y = 0.08 + 0.92 * Math.sqrt(u);
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      const d = RADIUS * 0.95;
      pos.set([Math.cos(a) * r * d, y * d, Math.sin(a) * r * d], i * 3);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.stars.frustumCulled = false;
    this.group.add(this.stars);

    this.moonMat = new THREE.MeshBasicMaterial({ color: 0xf4f1de, transparent: true, opacity: 0, fog: false, depthWrite: false });
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 12), this.moonMat);
    this.group.add(this.moon);
    const haloTex = radialTexture();
    this.halo = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: haloTex, color: 0xbcd2ff, transparent: true, opacity: 0, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }),
    );
    this.halo.scale.setScalar(70);
    this.group.add(this.halo);
  }

  /**
   * `night` 0..1, `glowAmount` 0..1 for the dusk glow around `sunDir`, `rain`
   * 0..1 hides the stars behind cloud.
   */
  update(camera: THREE.Camera, horizon: THREE.Color, top: THREE.Color, sunDir: THREE.Vector3, glowAmount: number, night: number, rain: number): void {
    this.group.position.copy(camera.position);
    this.uniforms.horizon.value.copy(horizon);
    this.uniforms.top.value.copy(top);
    this.uniforms.glowDir.value.copy(sunDir);
    this.uniforms.glowAmount.value = glowAmount;
    const clear = 1 - Math.min(1, rain * 1.4);
    const n = Math.max(0, night - 0.35) / 0.65;
    this.starMat.opacity = n * clear * 0.9;
    this.stars.rotation.y += 0.00005;
    // The moon rides opposite the sun.
    const m = sunDir.clone().negate();
    m.y = Math.max(0.25, m.y);
    m.normalize().multiplyScalar(RADIUS * 0.85);
    this.moon.position.copy(m);
    this.halo.position.copy(m);
    this.moonMat.opacity = n * clear;
    (this.halo.material as THREE.SpriteMaterial).opacity = n * clear * 0.35;
  }
}

/** A soft white dot fading to transparent: used for halos and light pools. */
export function radialTexture(size = 64): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
