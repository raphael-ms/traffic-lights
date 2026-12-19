import { initials, rankLabel, StandingState } from '../online/standing';
import { el } from './dom';

/** A stable, pleasant colour per name for avatar badges. */
export function avatarColor(name: string): string {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 62% 46%)`;
}

export function avatar(name: string | null, cls = 'avatar'): HTMLElement {
  const a = el('span', cls, name ? initials(name) : '👤');
  if (name) a.style.background = avatarColor(name);
  else a.classList.add('anon');
  return a;
}

/**
 * Top-bar account badge: "Sign in · get ranked" when signed out, the
 * player's name and global rank when signed in. Opens the ranking dialog.
 */
export class PlayerChip {
  readonly root = el('button', 'player-chip');
  onClick: (tab: 'ranking' | 'account') => void = () => {};
  private signedIn = false;

  constructor() {
    this.root.addEventListener('click', () => this.onClick(this.signedIn ? 'ranking' : 'account'));
    this.render({ player: null, rank: null, best: null, players: null });
  }

  render(s: StandingState): void {
    this.signedIn = !!s.player;
    this.root.replaceChildren();
    this.root.classList.toggle('signed-out', !s.player);
    const text = el('span', 'chip-text');
    if (!s.player) {
      text.append(el('span', 'chip-name', 'Sign in'), el('span', 'chip-sub', '🏆 Join the ranking'));
      this.root.append(avatar(null), text, el('span', 'chip-dot'));
      this.root.title = 'Sign in to put your runs on the global ranking and sync your city (L)';
      return;
    }
    const sub = s.rank ? `🏆 ${rankLabel(s.rank, s.players)}` : '🏆 Unranked: reach Town';
    text.append(el('span', 'chip-name', s.player.name), el('span', 'chip-sub', sub));
    this.root.append(avatar(s.player.name), text);
    this.root.title = 'Global ranking and your account (L)';
  }

  /** A short glow when the rank improves. */
  celebrate(): void {
    this.root.classList.remove('celebrate');
    void this.root.offsetWidth;
    this.root.classList.add('celebrate');
  }
}
