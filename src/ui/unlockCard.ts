import { Stage, Unlock } from '../game/progression';
import { el } from './dom';

/** How each unlock is introduced when the player reaches it. */
export const UNLOCK_INFO: Record<Unlock, { icon: string; name: string; text: string }> = {
  bus: { icon: '🚏', name: 'Bus stops (4)', text: 'Place two or more on a network and a bus line starts. Riders transfer between lines.' },
  roundabout: { icon: '⭕', name: 'Roundabouts (7)', text: 'Drivers yield on entry, so movements that do not cross flow together.' },
  oneway: { icon: '⬆️', name: 'One-way streets (9)', text: 'Drag along a road to point it. Pairs of one-ways make simple, fast junctions.' },
  taxi: { icon: '🚕', name: 'Taxi stands (5)', text: 'Each stand runs a small fleet that picks residents up nearby.' },
  adaptive: { icon: '🧠', name: 'Adaptive signals', text: 'In the lights inspector: greens follow the queues instead of a timer.' },
  avenue: { icon: '🛤️', name: 'Avenues (8)', text: 'Two lanes each way. Drag over roads to upgrade busy corridors.' },
  rideshare: { icon: '📱', name: 'Ride-hail zones (6)', text: 'Pickup spots so app rides stop off the lane instead of blocking it.' },
};

/** Card shown on reaching a stage, introducing the tools it unlocks. */
export class UnlockCard {
  readonly root = el('div', 'panel unlock-card');

  constructor() {
    this.root.style.display = 'none';
  }

  /** `extra` goes above the button, e.g. the run's new place on the ranking. */
  show(stage: Stage, extra?: HTMLElement | null): void {
    this.root.replaceChildren();
    this.root.append(el('div', 'unlock-title', `${stage.icon} Welcome to ${stage.name}!`));
    if (stage.unlocks.length > 0) {
      this.root.append(el('div', 'help-section', 'New tools'));
      for (const u of stage.unlocks) {
        const info = UNLOCK_INFO[u];
        const row = el('div', 'unlock-row');
        const text = el('div', 'unlock-text');
        text.append(el('div', 'unlock-name', info.name), el('div', 'unlock-desc', info.text));
        row.append(el('div', 'unlock-icon', info.icon), text);
        this.root.append(row);
      }
    } else {
      this.root.append(el('p', 'hint', stage.blurb));
    }
    if (stage.grant > 0) this.root.append(el('p', 'unlock-grant', `+$${stage.grant.toLocaleString()} development grant`));
    if (extra) this.root.append(extra);
    const ok = el('button', 'btn', 'Got it');
    ok.addEventListener('click', () => (this.root.style.display = 'none'));
    this.root.append(ok);
    this.root.style.display = 'block';
  }
}
