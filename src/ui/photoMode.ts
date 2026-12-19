import { el } from './dom';

/**
 * Photo mode: hides the interface, slowly circles the camera and offers a
 * button to save the view as a PNG.
 */
export class PhotoMode {
  readonly root = el('div', 'photo-bar');
  active = false;
  /** Slow automatic orbit while in photo mode. */
  orbit = true;
  onChange: (active: boolean) => void = () => {};
  onShoot: () => void = () => {};

  constructor() {
    const shoot = el('button', 'photo-btn primary', '📸 Save picture');
    shoot.addEventListener('click', () => this.onShoot());
    const spin = el('button', 'photo-btn', '⟳ Orbit');
    spin.classList.add('active');
    spin.addEventListener('click', () => {
      this.orbit = !this.orbit;
      spin.classList.toggle('active', this.orbit);
    });
    const exit = el('button', 'photo-btn', '✕ Exit (P)');
    exit.addEventListener('click', () => this.toggle());
    this.root.append(shoot, spin, exit);
    this.root.style.display = 'none';
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === 'p' || e.key === 'P') this.toggle();
      else if (e.key === 'Escape' && this.active) this.toggle();
    });
  }

  toggle(): void {
    this.active = !this.active;
    this.root.style.display = this.active ? 'flex' : 'none';
    this.onChange(this.active);
  }
}

/** File name for a saved picture, e.g. traffic-lights-day-5-2130.png. */
export function photoName(day: number, clock: string): string {
  return `traffic-lights-day-${day}-${clock.replace(/[^0-9]/g, '')}.png`;
}
