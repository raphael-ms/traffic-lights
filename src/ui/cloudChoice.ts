import { SaveData } from '../game/save';
import { STAGES } from '../game/progression';
import { DAY_LENGTH } from '../sim/clock';
import { el } from './dom';

function describe(d: SaveData): string {
  const s = STAGES[d.stage] ?? STAGES[0];
  const day = 1 + Math.floor((d.clock ?? 0) / DAY_LENGTH);
  const homes = d.buildings.filter((b) => b[0] === 'home').length;
  const mode = d.sandbox ? 'Sandbox' : `${s.icon} ${s.name}`;
  return `${mode} · day ${day} · ${homes} homes · saved ${new Date(d.savedAt).toLocaleString()}`;
}

/** Asks which city to keep when the cloud has one this device hasn't seen. */
export class CloudChoiceDialog {
  readonly root = el('div', 'help-backdrop');
  private card = el('div', 'panel help newgame');

  constructor() {
    this.root.append(this.card);
    this.root.style.display = 'none';
  }

  /** Resolves 'cloud' to load the cloud city or 'local' to keep this one. */
  ask(local: SaveData, cloud: SaveData, sameRun: boolean): Promise<'cloud' | 'local'> {
    this.card.replaceChildren();
    this.card.append(
      el('div', 'panel-title', '☁️ Continue your journey?'),
      el(
        'p',
        'hint',
        sameRun
          ? 'This city has moved further on another device.'
          : 'You have a different city saved in the cloud. Keeping this one will replace it.',
      ),
    );
    return new Promise((resolve) => {
      const option = (icon: string, name: string, desc: string, pick: 'cloud' | 'local') => {
        const b = el('button', 'newgame-option');
        const text = el('div', 'unlock-text');
        text.append(el('div', 'unlock-name', name), el('div', 'unlock-desc', desc));
        b.append(el('div', 'unlock-icon', icon), text);
        b.addEventListener('click', () => {
          this.root.style.display = 'none';
          resolve(pick);
        });
        this.card.append(b);
      };
      option('☁️', 'Continue the cloud city', describe(cloud), 'cloud');
      option('💻', 'Keep this city', describe(local), 'local');
      this.root.style.display = 'flex';
    });
  }
}
