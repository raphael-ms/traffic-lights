import { Cloud } from '../online/cloud';
import { rankLabel, Standing } from '../online/standing';
import { formatDays, RankedRun } from '../game/run';
import { SaveData } from '../game/save';
import { summarizeSave } from '../game/saveInfo';
import { GameMode } from './newGame';
import { avatar } from './playerChip';
import { LeaderboardTab, stageLabel, withTimeout } from './leaderboard';
import { el } from './dom';

export interface TitleOptions {
  /** The city saved on this device, or null when there is none. */
  local: SaveData | null;
}

type View = 'menu' | 'new' | 'load';

/**
 * Start screen over the live city: a classic game menu (Continue, New game,
 * Load game, Ranking, Create account) with a live top 3 under it, so the
 * ranking and sign-in are the first thing a player sees.
 */
export class TitleScreen {
  readonly root = el('div', 'title-screen');
  onContinue: () => void = () => {};
  onNew: (mode: GameMode) => void = () => {};
  onLoadCloud: (d: SaveData) => void = () => {};
  onHelp: () => void = () => {};
  onRanking: (tab: LeaderboardTab) => void = () => {};
  private panel = el('div', 'title-panel');
  private podium = el('div', 'title-top3');
  private view: View = 'menu';
  private cloudSave: SaveData | null | undefined = undefined;

  constructor(
    private cloud: Cloud,
    private standing: Standing,
    private opts: TitleOptions,
  ) {
    const logo = el('div', 'title-logo');
    logo.append(el('span', 'title-lamp', '🚦'), el('span', 'title-name', 'Traffic Lights'));
    const tag = el('div', 'title-tag', 'Be the traffic engineer of a growing city. Keep it moving and climb the global ranking.');
    const col = el('div', 'title-col');
    col.append(logo, tag, this.panel);
    if (cloud.enabled) col.append(this.podium);
    this.root.append(col, el('div', 'title-foot', '↑ ↓ choose · Enter select · Esc back'));
    standing.events.on('changed', () => {
      if (this.view === 'menu') this.show('menu');
    });
    cloud.events.on('player', () => {
      this.cloudSave = undefined;
      void this.loadTop3();
      if (this.view === 'load') this.show('load');
    });
    this.show('menu');
    if (cloud.enabled) void this.loadTop3();
  }

  get visible(): boolean {
    return this.root.isConnected && !this.root.classList.contains('gone');
  }

  /** Keyboard: arrows move between buttons, Escape goes back. True when handled. */
  key(e: KeyboardEvent): boolean {
    const buttons = [...this.panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      const next = at < 0 ? (step > 0 ? 0 : buttons.length - 1) : (at + step + buttons.length) % buttons.length;
      buttons[next]?.focus();
      e.preventDefault();
      return true;
    }
    if (e.key === 'Enter') {
      // A focused button activates itself; otherwise pick the highlighted one.
      if (buttons.includes(document.activeElement as HTMLButtonElement)) return true;
      this.panel.querySelector<HTMLButtonElement>('.title-item.primary')?.click();
      return true;
    }
    if (e.key === 'Escape' && this.view !== 'menu') {
      this.show('menu');
      return true;
    }
    return false;
  }

  private close(then: () => void): void {
    this.root.classList.add('leaving');
    setTimeout(() => {
      this.root.classList.add('gone');
      this.root.remove();
    }, 350);
    then();
  }

  private item(icon: string, label: string, sub: string, cls: string, fn: () => void): HTMLButtonElement {
    const b = el('button', `title-item ${cls}`) as HTMLButtonElement;
    const t = el('span', 'title-item-text');
    t.append(el('span', 'title-item-label', label), el('span', 'title-item-sub', sub));
    b.append(el('span', 'title-item-icon', icon), t);
    b.addEventListener('click', fn);
    return b;
  }

  private back(title: string): HTMLElement {
    const head = el('div', 'title-sub-head');
    const b = el('button', 'title-back', '← Back');
    b.addEventListener('click', () => this.show('menu'));
    head.append(b, el('span', 'title-sub-title', title));
    return head;
  }

  private show(view: View): void {
    const focused = this.panel.contains(document.activeElement);
    this.view = view;
    this.panel.replaceChildren();
    this.panel.dataset.view = view;
    if (view === 'menu') this.renderMenu();
    else if (view === 'new') this.renderNew();
    else this.renderLoad();
    // Keep keyboard players on a button after switching views.
    if (focused || view !== 'menu') this.panel.querySelector<HTMLButtonElement>('button.primary, .title-item')?.focus();
  }

  private renderMenu(): void {
    const menu = el('div', 'title-menu');
    const local = this.opts.local;
    if (local) {
      const s = summarizeSave(local);
      menu.append(this.item('▶', 'Continue', `${s.mode} · ${s.detail.split(' · ')[0]}`, 'primary', () => this.close(this.onContinue)));
    }
    menu.append(
      this.item('✨', 'New game', 'Campaign or sandbox', local ? '' : 'primary', () => this.show('new')),
      this.item('📂', 'Load game', this.cloud.enabled ? 'This device or your cloud save' : 'The city saved on this device', '', () => this.show('load')),
    );
    if (this.cloud.enabled) {
      const s = this.standing.state;
      const rankSub = s.player && s.rank ? `You are ${rankLabel(s.rank, s.players)}` : s.players ? `${s.players.toLocaleString()} engineer${s.players === 1 ? '' : 's'} ranked` : 'Fastest cities in the world';
      menu.append(this.item('🏆', 'Ranking', rankSub, 'rank', () => this.onRanking('ranking')));
      if (s.player) {
        const b = this.item('', s.player.name, 'Your account · sign out', 'account', () => this.onRanking('account'));
        b.querySelector('.title-item-icon')!.replaceChildren(avatar(s.player.name, 'avatar'));
        menu.append(b);
      } else {
        menu.append(this.item('🔑', 'Create account', 'Or sign in · email link, no password', 'signin', () => this.onRanking('account')));
      }
    }
    const links = el('div', 'title-links');
    const help = el('button', 'title-link', '❓ How to play');
    help.addEventListener('click', () => this.onHelp());
    links.append(help);
    this.panel.append(menu, links);
  }

  private renderNew(): void {
    this.panel.append(this.back('New game'));
    const opts: [GameMode, string, string, string][] = [
      ['campaign', '🏡', 'Campaign', this.cloud.enabled ? 'Grow a village into a megacity. Ranked when you are signed in.' : 'Grow a village into a megacity, unlocking tools as you go.'],
      ['sandbox', '🧪', 'Sandbox', 'The whole map, every tool and $1,000,000. No goals, not ranked.'],
    ];
    const list = el('div', 'title-menu');
    opts.forEach(([mode, icon, name, desc], i) => list.append(this.item(icon, name, desc, i === 0 ? 'primary' : '', () => this.close(() => this.onNew(mode)))));
    this.panel.append(list);
    if (this.opts.local) this.panel.append(el('div', 'title-note', '⚠️ Starting a new game replaces the city saved on this device.'));
  }

  private slot(icon: string, title: string, d: SaveData, cls: string, badge: string | null, fn: () => void): HTMLButtonElement {
    const s = summarizeSave(d);
    const b = this.item(icon, `${title}: ${s.mode}`, `${s.detail} · ${s.when}`, `slot ${cls}`, fn);
    if (badge) b.append(el('span', 'title-badge', badge));
    return b;
  }

  private renderLoad(): void {
    this.panel.append(this.back('Load game'));
    const list = el('div', 'title-menu');
    const local = this.opts.local;
    const remote = this.cloudSave;
    const newer = (a: SaveData, b: SaveData | null | undefined) => (b && a.savedAt > b.savedAt + 60000 ? 'Newest' : null);
    if (local) list.append(this.slot('💾', 'This device', local, 'primary', remote ? newer(local, remote) : null, () => this.close(this.onContinue)));
    else list.append(this.disabled('💾', 'This device', 'No city saved here yet'));
    if (this.cloud.enabled) {
      if (!this.cloud.player) {
        list.append(this.item('☁️', 'Cloud save', 'Sign in to load your city on any device', 'signin', () => this.onRanking('account')));
      } else if (remote === undefined) {
        list.append(this.disabled('☁️', 'Cloud save', 'Loading…'));
        void this.fetchCloud();
      } else if (remote === null) {
        list.append(this.disabled('☁️', 'Cloud save', 'Nothing saved to the cloud yet: play signed in and it syncs'));
      } else {
        list.append(this.slot('☁️', 'Cloud', remote, local ? '' : 'primary', local ? newer(remote, local) : null, () => this.close(() => this.onLoadCloud(remote))));
        if (local) list.append(el('div', 'title-note', 'Loading the cloud save replaces the city on this device.'));
      }
    }
    this.panel.append(list);
  }

  private disabled(icon: string, label: string, sub: string): HTMLButtonElement {
    const b = this.item(icon, label, sub, 'slot empty', () => {});
    b.disabled = true;
    return b;
  }

  private async fetchCloud(): Promise<void> {
    const d = await withTimeout(this.cloud.pullSave());
    this.cloudSave = d ?? null;
    if (this.view === 'load') this.show('load');
  }

  private async loadTop3(): Promise<void> {
    if (!this.podium.childElementCount) this.podium.append(el('p', 'hint', 'Loading the ranking…'));
    const rows = await withTimeout(this.cloud.leaderboard(3));
    const head = el('div', 'title-top3-head');
    head.append(el('span', '', '🏆 Top engineers'), el('span', 'title-live', 'LIVE'));
    this.podium.replaceChildren(head);
    if (!rows) {
      this.podium.append(el('p', 'hint', 'Offline: the ranking loads when you are back online.'));
      return;
    }
    if (rows.length === 0) {
      this.podium.append(el('p', 'hint', 'No runs yet. Reach Town to take the first spot!'));
      return;
    }
    const me = this.cloud.player?.id;
    rows.forEach((r: RankedRun, i) => {
      const row = el('button', 'title-row');
      if (r.user_id && r.user_id === me) row.classList.add('me');
      row.append(
        el('span', 'lb-rank', ['🥇', '🥈', '🥉'][i]),
        avatar(r.player_name, 'avatar small'),
        el('span', 'lb-name', r.player_name),
        el('span', 'lb-stage', stageLabel(r.stage)),
        el('span', 'lb-days', formatDays(r.sim_seconds)),
      );
      row.addEventListener('click', () => this.onRanking('ranking'));
      this.podium.append(row);
    });
  }
}
