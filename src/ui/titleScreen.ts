import { Cloud } from '../online/cloud';
import { rankLabel, Standing } from '../online/standing';
import { formatDays, RankedRun } from '../game/run';
import { GameMode } from './newGame';
import { avatar } from './playerChip';
import { LeaderboardTab, stageLabel, withTimeout } from './leaderboard';
import { el } from './dom';

export interface TitleOptions {
  /** One line about the saved city, or null when there is none. */
  saved: string | null;
}

/**
 * Opening menu over the live city: continue or start a game, see the top
 * of the global ranking and sign in, so both are the first thing a player sees.
 */
export class TitleScreen {
  readonly root = el('div', 'title-screen');
  onContinue: () => void = () => {};
  onNew: (mode: GameMode) => void = () => {};
  onHelp: () => void = () => {};
  onRanking: (tab: LeaderboardTab) => void = () => {};
  private preview = el('div', 'title-board');
  private accountBox = el('div', 'title-account');

  constructor(
    private cloud: Cloud,
    private standing: Standing,
    opts: TitleOptions,
  ) {
    const wrap = el('div', 'title-wrap');
    const left = el('div', 'title-left');
    const logo = el('div', 'title-logo');
    logo.append(el('span', 'title-lamp', '🚦'), el('span', 'title-name', 'Traffic Lights'));
    left.append(logo, el('div', 'title-tag', 'Be the traffic engineer of a growing city. Keep it moving and climb the global ranking.'));
    const menu = el('div', 'title-menu');
    const item = (icon: string, label: string, sub: string, cls: string, fn: () => void) => {
      const b = el('button', `title-item ${cls}`);
      const t = el('span', 'title-item-text');
      t.append(el('span', 'title-item-label', label), el('span', 'title-item-sub', sub));
      b.append(el('span', 'title-item-icon', icon), t);
      b.addEventListener('click', fn);
      menu.append(b);
      return b;
    };
    if (opts.saved) item('▶', 'Continue', opts.saved, 'primary', () => this.close(this.onContinue));
    item('🏡', opts.saved ? 'New campaign' : 'Play campaign', 'Village to megacity. Ranked when signed in.', opts.saved ? '' : 'primary', () =>
      this.close(() => this.onNew('campaign')),
    );
    item('🧪', 'Sandbox', 'Every tool, the whole map, no goals.', '', () => this.close(() => this.onNew('sandbox')));
    item('❓', 'How to play', 'Controls and tips.', 'ghost', () => this.onHelp());
    left.append(menu);
    if (opts.saved) left.append(el('div', 'title-note', 'Starting a new game replaces your saved city.'));

    const right = el('div', 'title-right');
    if (cloud.enabled) {
      const boardCard = el('div', 'title-card');
      const head = el('div', 'title-card-head');
      head.append(el('span', '', '🏆 Global ranking'), el('span', 'title-live', 'LIVE'));
      const count = el('div', 'title-count');
      standing.events.on('changed', (s) => {
        count.textContent = s.players ? `${s.players.toLocaleString()} engineer${s.players === 1 ? '' : 's'} ranked so far` : '';
      });
      const all = el('button', 'title-link', 'See the full ranking →');
      all.addEventListener('click', () => this.onRanking('ranking'));
      boardCard.append(head, count, this.preview, all);
      right.append(this.accountBox, boardCard);
      standing.events.on('changed', () => this.renderAccount());
      cloud.events.on('player', () => this.loadPreview());
      this.renderAccount();
      void this.loadPreview();
    } else {
      const card = el('div', 'title-card');
      card.append(el('div', 'title-card-head', '🏆 Global ranking'), el('p', 'hint', 'Online ranking is not set up for this copy of the game.'));
      right.append(card);
    }
    wrap.append(left, right);
    this.root.append(wrap, el('div', 'title-foot', 'Space pause · T traffic · R report · L ranking · ? help'));
  }

  get visible(): boolean {
    return this.root.isConnected && !this.root.classList.contains('gone');
  }

  private close(then: () => void): void {
    this.root.classList.add('leaving');
    setTimeout(() => {
      this.root.classList.add('gone');
      this.root.remove();
    }, 350);
    then();
  }

  private renderAccount(): void {
    const s = this.standing.state;
    this.accountBox.replaceChildren();
    if (!s.player) {
      this.accountBox.classList.add('out');
      const b = el('button', 'title-signin');
      const t = el('span', 'title-item-text');
      t.append(el('span', 'title-item-label', 'Sign in / Create account'), el('span', 'title-item-sub', 'Put your runs on the ranking and sync your city. No password.'));
      b.append(el('span', 'title-item-icon', '🔑'), t);
      b.addEventListener('click', () => this.onRanking('account'));
      this.accountBox.append(b);
      return;
    }
    this.accountBox.classList.remove('out');
    const row = el('button', 'title-who');
    const t = el('span', 'title-item-text');
    t.append(
      el('span', 'title-item-label', `Welcome, ${s.player.name}`),
      el('span', 'title-item-sub', s.rank ? `🏆 Your best run is ${rankLabel(s.rank, s.players)}` : '🏆 Reach Town in a campaign to get ranked'),
    );
    row.append(avatar(s.player.name, 'avatar big'), t);
    row.addEventListener('click', () => this.onRanking('account'));
    this.accountBox.append(row);
  }

  private async loadPreview(): Promise<void> {
    this.preview.replaceChildren(el('p', 'hint', 'Loading…'));
    const rows = await withTimeout(this.cloud.leaderboard(5));
    this.preview.replaceChildren();
    if (!rows) {
      this.preview.append(el('p', 'hint', 'Offline: the ranking will load when you are back online.'));
      return;
    }
    if (rows.length === 0) {
      this.preview.append(el('p', 'hint', 'No runs yet. Reach Town to take the first spot!'));
      return;
    }
    const me = this.cloud.player?.id;
    rows.forEach((r: RankedRun, i) => {
      const row = el('div', 'title-row');
      if (r.user_id && r.user_id === me) row.classList.add('me');
      row.append(
        el('span', 'lb-rank', i < 3 ? ['🥇', '🥈', '🥉'][i] : String(i + 1)),
        avatar(r.player_name, 'avatar small'),
        el('span', 'lb-name', r.player_name),
        el('span', 'lb-stage', stageLabel(r.stage)),
        el('span', 'lb-days', formatDays(r.sim_seconds)),
      );
      this.preview.append(row);
    });
  }
}
