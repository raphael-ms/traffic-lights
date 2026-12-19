import * as THREE from 'three';
import { Game } from '../game/game';
import { tileCenter } from '../sim/grid';
import { Jam } from '../sim/jams';
import { Sound } from './sound';

/** Distance from the camera's focus at which a honk fades out completely. */
export const HONK_RANGE = 30;
/** Most jams that honk on one update. */
const MAX_HONKING_JAMS = 3;

/** Chance per second that a jam of this many stuck vehicles honks. */
export function honkRate(vehicles: number): number {
  return Math.min(0.5, 0.05 + vehicles * 0.02);
}

/** Loudness 0..1 of a sound at this distance from the camera's focus. */
export function falloff(distance: number): number {
  return Math.max(0, 1 - distance / HONK_RANGE) ** 1.5;
}

/**
 * Turns what is happening in the city into ambient sound: honks from jams,
 * panned to where they are on screen, crowd noise during events, thunder in
 * heavy rain, birds by day and crickets by night.
 */
export class Soundscape {
  private v = new THREE.Vector3();
  private thunderCooldown = 0;

  constructor(
    private sound: Sound,
    private game: Game,
    private camera: THREE.Camera,
    private focus: () => THREE.Vector3,
  ) {}

  /** Call a few times per second with the real seconds since the last call. */
  update(dt: number, night: number): void {
    const g = this.game;
    const running = g.speed > 0;
    const rain = g.weather.intensity;
    this.sound.setCrowd(running && g.happenings.current ? 1 : 0);
    this.sound.setNight(running ? night * (1 - rain) : 0);
    this.siren(running);
    if (!running) return;
    this.honks(g.jams, dt);
    this.thunderCooldown -= dt;
    if (rain > 0.8 && this.thunderCooldown <= 0 && Math.random() < dt * 0.05) {
      this.sound.thunder();
      this.thunderCooldown = 12;
    }
    if (night < 0.3 && rain < 0.2 && Math.random() < dt * 0.12) this.sound.bird(Math.random() * 1.6 - 0.8);
  }

  private honks(jams: Jam[], dt: number): void {
    const grid = this.game.world.grid;
    const focus = this.focus();
    // Biggest jams first, so the worst bottleneck is the one you hear.
    const worst = [...jams].sort((a, b) => b.vehicles - a.vehicles).slice(0, MAX_HONKING_JAMS);
    for (const jam of worst) {
      if (Math.random() >= honkRate(jam.vehicles) * dt) continue;
      const c = tileCenter(grid, grid.xOf(jam.tile), grid.zOf(jam.tile));
      const vol = falloff(Math.hypot(c.x - focus.x, c.z - focus.z));
      if (vol <= 0) continue;
      this.v.set(c.x, 0, c.z).project(this.camera);
      const kind = Math.random() < 0.15 ? 'bus' : 'car';
      this.sound.honk(kind, this.v.x, vol, Math.random() < 0.3);
    }
  }

  /** The nearest ambulance's siren, louder as the camera gets close. */
  private siren(running: boolean): void {
    const v = running ? this.game.emergencies.current?.vehicle : null;
    if (!v) {
      this.sound.setSiren(0, 0);
      return;
    }
    const focus = this.focus();
    // Sirens carry: audible from twice as far as a honk, never fully silent.
    const vol = Math.max(0.15, falloff(Math.hypot(v.x - focus.x, v.z - focus.z) / 2));
    this.v.set(v.x, 0, v.z).project(this.camera);
    this.sound.setSiren(vol, this.v.x);
  }
}
