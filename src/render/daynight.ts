import * as THREE from 'three';

const SKY_DAY = new THREE.Color(0xcfe3ef);
const SKY_DUSK = new THREE.Color(0xf2b880);
const SKY_NIGHT = new THREE.Color(0x1a2438);
const TOP_DAY = new THREE.Color(0x4f8fd0);
const TOP_DUSK = new THREE.Color(0x5b6fa8);
const TOP_NIGHT = new THREE.Color(0x070b18);
const TOP_RAIN = new THREE.Color(0x6b7785);
const SUN_DAY = new THREE.Color(0xffffff);
const SUN_DUSK = new THREE.Color(0xffb36b);
const MOON = new THREE.Color(0x9fb4e8);
const SKY_RAIN = new THREE.Color(0x8d99a6);

/** Drives sky colour, fog, sun angle and light intensity from the hour. */
export class DayNightLighting {
  /** Horizon and fog colour. */
  readonly sky = new THREE.Color();
  /** Colour at the zenith, for the sky dome. */
  readonly top = new THREE.Color();
  /** Unit vector towards the sun (below the horizon at night). */
  readonly sunDir = new THREE.Vector3(1, 0.5, 0);
  /** 0 in daylight, 1 at night; eases through dusk and dawn. */
  night = 0;
  /** 0..1, how strongly the low sun tints the sky (dusk and dawn). */
  glow = 0;

  constructor(
    private scene: THREE.Scene,
    private sun: THREE.DirectionalLight,
    private hemi: THREE.HemisphereLight,
  ) {}

  /** `rain` is the weather intensity, 0 (dry) to 1 (heavy rain). */
  update(hour: number, rain = 0): void {
    // Daylight 0 at night, 1 at noon; sunrise ~6, sunset ~19.
    const dayT = Math.sin((Math.PI * (hour - 6)) / 13);
    const daylight = Math.max(0, dayT);
    this.night = Math.min(1, Math.max(0, 1 - dayT * 4));
    // Dusk/dawn glow peaks when the sun is low.
    const low = daylight > 0 ? Math.max(0, 1 - daylight * 3) : Math.max(0, 1 + dayT * 4);
    this.glow = low * (1 - rain * 0.8);

    if (daylight > 0) {
      this.sky.copy(SKY_DAY).lerp(SKY_DUSK, low * 0.8);
      this.top.copy(TOP_DAY).lerp(TOP_DUSK, low * 0.7);
    } else {
      this.sky.copy(SKY_NIGHT).lerp(SKY_DUSK, low * 0.6);
      this.top.copy(TOP_NIGHT).lerp(TOP_DUSK, low * 0.5);
    }
    if (rain > 0) {
      const k = rain * 0.65 * (daylight > 0 ? 1 : 0.4);
      this.sky.lerp(SKY_RAIN, k);
      this.top.lerp(TOP_RAIN, k);
    }
    (this.scene.background as THREE.Color).copy(this.sky);
    this.scene.fog?.color.copy(this.sky);

    const angle = (Math.PI * (hour - 6)) / 13;
    this.sunDir.set(Math.cos(angle), Math.sin(angle), 0.35).normalize();
    this.sun.position.set(Math.cos(angle) * 60, 10 + Math.max(0, Math.sin(angle)) * 55, 25);
    // At night the "sun" light becomes dim blue moonlight.
    const moon = this.night;
    this.sun.intensity = (0.3 + daylight * 1.3) * (1 - 0.45 * rain);
    this.sun.color.copy(SUN_DAY).lerp(SUN_DUSK, low).lerp(MOON, moon * 0.85);
    this.hemi.intensity = (0.62 + daylight * 0.58) * (1 - 0.1 * rain);
    this.hemi.color.set(daylight > 0 ? 0xffffff : 0x9fb0dc);
  }
}
