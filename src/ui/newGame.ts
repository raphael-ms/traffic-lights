import { el } from './dom';

export type GameMode = 'campaign' | 'sandbox';

/** Modal for starting over: pick the campaign or a free-build sandbox. */
export class NewGameDialog {
  readonly root = el('div', 'help-backdrop');
  onPick: (mode: GameMode) => void = () => {};

  constructor() {
    const card = el('div', 'panel help newgame');
    const head = el('div', 'panel-head');
    const close = el('button', 'panel-close', '×');
    close.addEventListener('click', () => this.hide());
    head.append(el('div', 'panel-title', '↺ New game'), close);
    card.append(head, el('p', 'hint', 'Your current city will be replaced.'));
    const options: [GameMode, string, string, string][] = [
      ['campaign', '🏡', 'Campaign', 'Start as a village with $2,000. Meet the goals to unlock tools and land, all the way to a megacity.'],
      ['sandbox', '🧪', 'Sandbox', 'The whole map, every tool and $1,000,000. No goals: build and experiment freely.'],
    ];
    for (const [mode, icon, name, desc] of options) {
      const b = el('button', 'newgame-option');
      const text = el('div', 'unlock-text');
      text.append(el('div', 'unlock-name', name), el('div', 'unlock-desc', desc));
      b.append(el('div', 'unlock-icon', icon), text);
      b.addEventListener('click', () => {
        this.hide();
        this.onPick(mode);
      });
      card.append(b);
    }
    this.root.append(card);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.hide();
    });
    this.hide();
  }

  show(): void {
    this.root.style.display = 'flex';
  }

  hide(): void {
    this.root.style.display = 'none';
  }
}
