import { Board, Cloud, localName, MAX_NAME } from '../online/cloud';
import { formatDays, RankedRun, RunSummary } from '../game/run';
import { STAGES } from '../game/progression';
import { rankLabel, Standing } from '../online/standing';
import { avatar } from './playerChip';
import { el } from './dom';

export function stageLabel(stage: number): string {
  const s = STAGES[stage];
  return s ? `${s.icon} ${s.name}` : '?';
}

export type LeaderboardTab = 'ranking' | 'account';

const BOARDS: [Board, string, string][] = [
  ['all', 'All time', 'Ranked by the highest stage reached, then by the fewest in-game days it took.'],
  ['week', 'This week', 'Runs played since Monday (UTC). Everyone starts the week level.'],
  ['population', 'Biggest cities', "Every player's best run, ranked by population."],
];

/** Modal with the global ranking and the player's account (sign in to rank and continue anywhere). */
export class LeaderboardDialog {
  readonly root = el('div', 'help-backdrop');
  private card = el('div', 'panel help leaderboard');
  private tabs = el('div', 'lb-tabs');
  private tabButtons = new Map<LeaderboardTab, HTMLButtonElement>();
  private rankingPane = el('div', 'lb-pane');
  private accountPane = el('div', 'lb-pane');
  private boardSeg = el('div', 'seg');
  private boardHint = el('p', 'hint');
  private podium = el('div', 'lb-podium');
  private table = el('div', 'lb-table');
  private you = el('div', 'lb-you');
  private account = el('div', 'lb-account');
  private status = el('p', 'hint lb-status');
  private tab: LeaderboardTab = 'ranking';
  private board: Board = 'all';
  /** The current run, or null in sandbox. */
  currentRun: () => RunSummary | null = () => null;
  private loading = 0;

  constructor(
    private cloud: Cloud,
    private standing: Standing,
  ) {
    const head = el('div', 'panel-head');
    const close = el('button', 'panel-close', '×');
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', () => this.hide());
    head.append(el('div', 'panel-title', '🏆 Global ranking'), close);
    for (const [id, label] of [
      ['ranking', '🏆 Ranking'],
      ['account', '👤 Account'],
    ] as [LeaderboardTab, string][]) {
      const b = el('button', 'lb-tab', label);
      b.addEventListener('click', () => this.setTab(id));
      this.tabButtons.set(id, b);
      this.tabs.append(b);
    }
    for (const [id, label] of BOARDS) {
      const b = el('button', 'seg-btn', label);
      b.dataset.board = id;
      b.addEventListener('click', () => {
        this.board = id;
        this.refresh();
      });
      this.boardSeg.append(b);
    }
    this.rankingPane.append(this.you, this.boardSeg, this.boardHint, this.podium, this.table);
    this.accountPane.append(this.account, this.status);
    this.card.append(head, this.tabs, this.rankingPane, this.accountPane);
    this.root.append(this.card);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.hide();
    });
    cloud.events.on('player', () => {
      if (this.visible) this.refresh();
    });
    standing.events.on('changed', () => {
      if (this.visible) this.renderYou();
    });
    this.hide();
  }

  get visible(): boolean {
    return this.root.style.display !== 'none';
  }

  toggle(tab?: LeaderboardTab): void {
    if (this.visible) this.hide();
    else this.show(tab);
  }

  show(tab: LeaderboardTab = this.cloud.player ? 'ranking' : 'account'): void {
    this.root.style.display = 'flex';
    this.status.textContent = '';
    this.setTab(tab);
  }

  hide(): void {
    this.root.style.display = 'none';
  }

  private setTab(tab: LeaderboardTab): void {
    this.tab = tab;
    for (const [id, b] of this.tabButtons) b.classList.toggle('active', id === tab);
    this.rankingPane.style.display = tab === 'ranking' ? 'block' : 'none';
    this.accountPane.style.display = tab === 'account' ? 'block' : 'none';
    this.refresh();
  }

  private async refresh(): Promise<void> {
    this.renderYou();
    this.renderAccount();
    if (this.tab !== 'ranking') return;
    for (const b of this.boardSeg.children) (b as HTMLElement).classList.toggle('active', (b as HTMLElement).dataset.board === this.board);
    this.boardHint.textContent = BOARDS.find((b) => b[0] === this.board)![2];
    const ticket = ++this.loading;
    this.podium.replaceChildren();
    this.table.replaceChildren(el('p', 'hint', 'Loading…'));
    const board = this.board;
    const [rows, mine] = await Promise.all([
      withTimeout(this.cloud.leaderboard(50, board)),
      board === 'all' ? withTimeout(this.cloud.myRank()) : Promise.resolve(null),
    ]);
    if (ticket !== this.loading) return;
    this.renderTable(rows, mine);
  }

  private renderYou(): void {
    const r = this.currentRun();
    const s = this.standing.state;
    this.you.replaceChildren();
    const line = el('div', 'lb-you-line');
    if (!r) line.textContent = '🧪 Sandbox games are not ranked. Start a campaign to compete.';
    else if (r.stage === 0) line.textContent = `This run: ${stageLabel(0)}. Reach Town to get on the board.`;
    else line.textContent = `This run: ${stageLabel(r.stage)} in ${formatDays(r.simSeconds)}`;
    this.you.append(line);
    if (!this.cloud.player) {
      const cta = el('button', 'lb-cta', '🔑 Sign in to put this run on the ranking');
      cta.addEventListener('click', () => this.setTab('account'));
      this.you.append(cta);
    } else if (s.rank) {
      this.you.append(el('div', 'lb-you-rank', `Your best: ${rankLabel(s.rank, s.players)} worldwide`));
    }
  }

  private renderTable(rows: RankedRun[] | null, mine: { rank: number; run: RankedRun } | null): void {
    this.table.replaceChildren();
    this.podium.replaceChildren();
    if (!rows) {
      this.table.append(el('p', 'hint', 'Could not load the ranking. Check your connection.'));
      return;
    }
    if (rows.length === 0) {
      this.table.append(el('p', 'hint', this.board === 'week' ? 'No runs this week yet. Take the top spot!' : 'No runs yet. Be the first to reach Town!'));
      return;
    }
    const me = this.cloud.player?.id;
    // Gold in the middle, silver left, bronze right.
    const order = [1, 0, 2].filter((i) => i < rows.length);
    for (const i of order) {
      const r = rows[i];
      const spot = el('div', `lb-spot place-${i + 1}`);
      if (r.user_id && r.user_id === me) spot.classList.add('me');
      spot.append(
        el('div', 'lb-medal', ['🥇', '🥈', '🥉'][i]),
        avatar(r.player_name, 'avatar big'),
        el('div', 'lb-spot-name', r.player_name),
        el('div', 'lb-spot-stat', this.board === 'population' ? `👥 ${r.population.toLocaleString()}` : stageLabel(r.stage)),
        el('div', 'lb-step', String(i + 1)),
      );
      this.podium.append(spot);
    }
    const addRow = (rank: number, r: RankedRun) => {
      const row = el('div', 'lb-row');
      if (r.user_id && r.user_id === me) row.classList.add('me');
      row.append(
        el('span', 'lb-rank', String(rank)),
        avatar(r.player_name, 'avatar small'),
        el('span', 'lb-name', r.player_name),
        el('span', 'lb-stage', stageLabel(r.stage)),
        el('span', 'lb-days', formatDays(r.sim_seconds)),
        el('span', 'lb-pop', `👥 ${r.population.toLocaleString()}`),
      );
      this.table.append(row);
    };
    rows.slice(3).forEach((r, i) => addRow(i + 4, r));
    if (mine && !rows.some((r) => r.user_id === me)) {
      this.table.append(el('div', 'lb-gap', '⋯'));
      addRow(mine.rank, mine.run);
    }
  }

  private renderAccount(): void {
    this.account.replaceChildren();
    const p = this.cloud.player;
    if (!p) {
      const hero = el('div', 'lb-signin-hero');
      hero.append(
        el('div', 'lb-signin-icon', '🔑'),
        el('div', 'lb-signin-title', 'Sign in or create an account'),
        el('p', 'hint', 'No password needed: we email you a sign-in link. New emails get an account automatically.'),
      );
      const perks = el('ul', 'lb-perks');
      for (const t of ['🏆 Your campaign runs go on the global ranking', '☁️ Your city syncs to the cloud', '📱 Carry on from any device']) perks.append(el('li', '', t));
      const name = input('text', 'Display name (shown on the ranking)', localName());
      name.maxLength = MAX_NAME;
      const email = input('email', 'Email', '');
      email.autocomplete = 'email';
      const send = el('button', 'btn', '✉️ Email me a sign-in link');
      const submit = async () => {
        if (!email.value.includes('@')) {
          this.say('Enter your email address.');
          email.focus();
          return;
        }
        send.disabled = true;
        this.say('Sending…');
        const err = await this.cloud.sendMagicLink(email.value, name.value);
        send.disabled = false;
        this.say(err ? `Could not send the link: ${err}` : `📬 Check ${email.value.trim()} and open the link to sign in. You can keep playing meanwhile.`);
      };
      send.addEventListener('click', submit);
      email.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
      this.account.append(hero, perks, name, email, send);
      return;
    }
    const who = el('div', 'lb-who');
    const text = el('div', 'lb-who-text');
    text.append(el('div', 'lb-who-name', p.name), el('div', 'hint', p.email ?? ''));
    who.append(avatar(p.name, 'avatar big'), text);
    this.account.append(who);
    const s = this.standing.state;
    this.account.append(
      el('p', 'hint', s.rank ? `🏆 Global rank ${rankLabel(s.rank, s.players)}. ☁️ Your city syncs to the cloud while you play.` : '☁️ Your city syncs to the cloud while you play. Reach Town to get ranked.'),
    );
    const name = input('text', 'Display name', p.name);
    name.maxLength = MAX_NAME;
    const rename = el('button', 'btn', 'Change name');
    rename.addEventListener('click', async () => {
      const err = await this.cloud.rename(name.value);
      this.say(err ? `Could not rename: ${err}` : 'Name updated.');
      if (!err) void this.standing.refresh();
    });
    const out = el('button', 'btn danger', 'Sign out');
    out.addEventListener('click', async () => {
      await this.cloud.signOut();
      this.say('Signed out. Your city stays on this device.');
    });
    const runs = el('div', 'lb-runs');
    this.account.append(el('div', 'help-section', 'Your runs'), runs, name, rename, out);
    runs.append(el('p', 'hint', 'Loading…'));
    void withTimeout(this.cloud.myRuns()).then((rows) => {
      runs.replaceChildren();
      if (!rows || rows.length === 0) {
        runs.append(el('p', 'hint', rows ? 'No ranked runs yet. Reach Town in a campaign to post one.' : 'Could not load your runs.'));
        return;
      }
      for (const r of rows) {
        const row = el('div', 'lb-row run');
        row.append(
          el('span', 'lb-stage', stageLabel(r.stage)),
          el('span', 'lb-days', formatDays(r.sim_seconds)),
          el('span', 'lb-pop', `👥 ${r.population.toLocaleString()}`),
          el('span', 'lb-when', new Date(r.updated_at).toLocaleDateString()),
        );
        runs.append(row);
      }
    });
  }

  private say(text: string): void {
    this.status.textContent = text;
  }
}

/** Give up on a slow request so the dialog can say so instead of loading forever. */
export function withTimeout<T>(p: Promise<T | null>, ms = 8000): Promise<T | null> {
  return Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

export function input(type: string, placeholder: string, value: string): HTMLInputElement {
  const i = el('input', 'lb-input');
  i.type = type;
  i.placeholder = placeholder;
  i.value = value;
  i.setAttribute('aria-label', placeholder);
  return i;
}
