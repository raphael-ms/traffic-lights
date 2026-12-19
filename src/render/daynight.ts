import * as THREE from 'three';

const SKY_DAY = new THREE.Color(0xcfe3ef);
const SKY_DUSK = new THREE.Color(0xf2b880);
const SKY_NIGHT = new THREE.Color(0x1d2a40);
const SUN_DAY = new THREE.Color(0xffffff);
const SUN_DUSK = new THREE.Color(0xffb36b);
const SKY_RAIN = new THREE.Color(0x8d99a6);

/** Drives sky colour, fog, sun angle and light intensity from the hour. */
export class DayNightLighting {
  private sky = new THREE.Color();
  /** 0 in daylight, 1 at night; eases through dusk and dawn. */
  night = 0;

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
    // Dusk/dawn glow peaks when the sun is low.
    this.night = Math.min(1, Math.max(0, 1 - dayT * 4));
    const low = daylight > 0 ? Math.max(0, 1 - daylight * 3) : Math.max(0, 1 + dayT * 4);

    if (daylight > 0) this.sky.copy(SKY_DAY).lerp(SKY_DUSK, low * 0.8);
    else this.sky.copy(SKY_NIGHT).lerp(SKY_DUSK, low * 0.6);
    if (rain > 0) this.sky.lerp(SKY_RAIN, rain * 0.65 * (daylight > 0 ? 1 : 0.4));
    (this.scene.background as THREE.Color).copy(this.sky);
    this.scene.fog?.color.copy(this.sky);

    const angle = (Math.PI * (hour - 6)) / 13;
    this.sun.position.set(Math.cos(angle) * 60, 10 + Math.max(0, Math.sin(angle)) * 55, 25);
    this.sun.intensity = (0.45 + daylight * 1.15) * (1 - 0.45 * rain);
    this.sun.color.copy(SUN_DAY).lerp(SUN_DUSK, low);
    this.hemi.intensity = (0.95 + daylight * 0.25) * (1 - 0.1 * rain);
    this.hemi.color.set(daylight > 0 ? 0xffffff : 0xb8c8ec);
  }
}
