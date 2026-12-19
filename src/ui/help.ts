import { el } from './dom';

const SECTIONS: [string, [string, string][]][] = [
  [
    'Camera',
    [
      ['Right-drag / WASD', 'Pan'],
      ['Scroll', 'Zoom'],
      ['Middle-drag', 'Rotate'],
    ],
  ],
  [
    'Building',
    [
      ['1', 'Inspect'],
      ['2', 'Road (drag)'],
      ['8', 'Avenue: 2 lanes each way (drag over roads to upgrade, from City)'],
      ['9', 'One-way street: drag along a road to set its direction, click to cycle (from Town)'],
      ['3', 'Traffic lights'],
      ['7', 'Roundabout (from Town)'],
      ['4 / 5 / 6', 'Bus stop / Taxi stand / Ride-hail zone'],
      ['0', 'Bulldoze (click a stop or lights to remove only that)'],
      ['Right-click / Esc', 'Cancel drag'],
      ['Ctrl/⌘ + Z', 'Undo the last build or bulldoze (full refund)'],
    ],
  ],
  [
    'Simulation',
    [
      ['Space', 'Pause / resume'],
      ['T', 'Traffic heatmap'],
      ['R', 'City report (charts and trip modes)'],
      ['M', 'Mute / unmute sound'],
      ['P', 'Photo mode: hide the interface and save a picture'],
      ['L', 'Global ranking and account (when online features are on)'],
      ['?', 'This help'],
    ],
  ],
];

/** Modal listing controls and the core loop. */
export class HelpOverlay {
  readonly root = el('div', 'help-backdrop');

  constructor() {
    const card = el('div', 'panel help');
    const head = el('div', 'panel-head');
    const close = el('button', 'panel-close', '×');
    close.addEventListener('click', () => this.hide());
    head.append(el('div', 'panel-title', '🚦 How to play'), close);
    card.append(head);
    card.append(
      el(
        'p',
        'hint',
        'You are the city traffic engineer. Residents drive between homes, jobs and shops. Keep traffic flowing so the city grows from a village into a megacity. Bad traffic slows growth and earns you less.',
      ),
    );
    for (const [title, rows] of SECTIONS) {
      card.append(el('div', 'help-section', title));
      for (const [k, v] of rows) {
        const r = el('div', 'kv');
        r.append(el('span', 'kbd', k), el('span', 'v', v));
        card.append(r);
      }
    }
    this.root.append(card);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.hide();
    });
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.key === '?') this.toggle();
      else if (e.key === 'Escape') this.hide();
    });
    this.hide();
  }

  get visible(): boolean {
    return this.root.style.display !== 'none';
  }

  toggle(): void {
    if (this.root.style.display === 'none') this.show();
    else this.hide();
  }

  show(): void {
    this.root.style.display = 'flex';
  }

  hide(): void {
    this.root.style.display = 'none';
  }
}
