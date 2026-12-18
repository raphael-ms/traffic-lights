import { Cloud, localName, MAX_NAME } from '../online/cloud';
import { formatDays, RankedRun, RunSummary } from '../game/run';
import { STAGES } from '../game/progression';
import { el } from './dom';

function stageLabel(stage: number): string {
  const s = STAGES[stage];
  return s ? `${s.icon} ${s.name}` : '?';
}

/** Modal with the run ranking and the player's account (sign in to rank and continue anywhere). */
export class LeaderboardDialog {
  readonly root = el('div', 'help-backdrop');
  private card = el('div', 'panel help leaderboard');
  private table = el('div', 'lb-table');
  private you = el('div', 'lb-you');
  private account = el('div', 'lb-account');
  private status = el('p', 'hint lb-status');
  /** The current run, or null in sandbox. */
  currentRun: () => RunSummary | null = () => null;
  private loading = 0;

  constructor(private cloud: Cloud) {
    const head = el('div', 'panel-head');
    const close = el('button', 'panel-close', '×');
    close.addEventListener('click', () => this.hide());
    head.append(el('div', 'panel-title', '🏆 Leaderboard'), close);
    this.card.append(
      head,
      el('p', 'hint', 'Campaign runs rank by the highest stage reached, then by the fewest in-game days it took.'),
      this.you,
      this.table,
      el('div', 'help-section', 'Account'),
      this.account,
      this.status,
    );
    this.root.append(this.card);
    this.root.addEventListener('click', (e) => {
      if (e.target === this.root) this.hide();
    });
    cloud.events.on('player', () => {
      if (this.visible) this.refresh();
    });
    this.hide();
  }

  get visible(): boolean {
    return this.root.style.display !== 'none';
  }

  toggle(): void {
    if (this.visible) this.hide();
    else this.show();
  }

  show(): void {
    this.root.style.display = 'flex';
    this.status.textContent = '';
    this.refresh();
  }

  hide(): void {
    this.root.style.display = 'none';
  }

  private async refresh(): Promise<void> {
    this.renderYou();
    this.renderAccount();
    const ticket = ++this.loading;
    this.table.replaceChildren(el('p', 'hint', 'Loading…'));
    const [rows, mine] = await Promise.all([withTimeout(this.cloud.leaderboard()), withTimeout(this.cloud.myRank())]);
    if (ticket !== this.loading) return;
    this.renderTable(rows, mine);
  }

  private renderYou(): void {
    const r = this.currentRun();
    this.you.replaceChildren();
    if (!r) {
      this.you.append(el('div', 'lb-you-line', '🧪 Sandbox games are not ranked.'));
      return;
    }
    const line =
      r.stage === 0
        ? `This run: ${stageLabel(0)}. Reach Town to get on the board.`
        : `This run: ${stageLabel(r.stage)} in ${formatDays(r.simSeconds)}`;
    this.you.append(el('div', 'lb-you-line', line));
  }

  private renderTable(rows: RankedRun[] | null, mine: { rank: number; run: RankedRun } | null): void {
    this.table.replaceChildren();
    if (!rows) {
      this.table.append(el('p', 'hint', 'Could not load the leaderboard. Check your connection.'));
      return;
    }
    if (rows.length === 0) {
      this.table.append(el('p', 'hint', 'No runs yet. Be the first to reach Town!'));
      return;
    }
    const me = this.cloud.player?.id;
    const addRow = (rank: number, r: RankedRun) => {
      const row = el('div', 'lb-row');
      if (r.user_id && r.user_id === me) row.classList.add('me');
      row.append(
        el('span', 'lb-rank', rank <= 3 ? ['🥇', '🥈', '🥉'][rank - 1] : String(rank)),
        el('span', 'lb-name', r.player_name),
        el('span', 'lb-stage', stageLabel(r.stage)),
        el('span', 'lb-days', formatDays(r.sim_seconds)),
        el('span', 'lb-pop', `👥 ${r.population.toLocaleString()}`),
      );
      this.table.append(row);
    };
    rows.forEach((r, i) => addRow(i + 1, r));
    if (mine && !rows.some((r) => r.user_id === me)) {
      this.table.append(el('div', 'lb-gap', '⋯'));
      addRow(mine.rank, mine.run);
    }
  }

  private renderAccount(): void {
    this.account.replaceChildren();
    const p = this.cloud.player;
    if (!p) {
      this.account.append(
        el('p', 'hint', 'Sign in to put your runs on the board and keep your city in the cloud, so you can carry on from any device.'),
      );
      const name = input('text', 'Display name', localName());
      name.maxLength = MAX_NAME;
      const email = input('email', 'Email', '');
      const send = el('button', 'btn', '✉️ Email me a sign-in link');
      const submit = async () => {
        if (!email.value.includes('@')) {
          this.say('Enter your email address.');
          return;
        }
        send.disabled = true;
        this.say('Sending…');
        const err = await this.cloud.sendMagicLink(email.value, name.value);
        send.disabled = false;
        this.say(err ? `Could not send the link: ${err}` : `Check ${email.value.trim()} and open the link to sign in.`);
      };
      send.addEventListener('click', submit);
      email.addEventListener('keydown', (e) => e.key === 'Enter' && submit());
      this.account.append(name, email, send);
      return;
    }
    this.account.append(el('div', 'lb-you-line', `Signed in as ${p.name}${p.email ? ` (${p.email})` : ''}`));
    this.account.append(el('p', 'hint', '☁️ Your city syncs to the cloud while you play.'));
    const name = input('text', 'Display name', p.name);
    name.maxLength = MAX_NAME;
    const rename = el('button', 'btn', 'Change name');
    rename.addEventListener('click', async () => {
      const err = await this.cloud.rename(name.value);
      this.say(err ? `Could not rename: ${err}` : 'Name updated.');
    });
    const out = el('button', 'btn danger', 'Sign out');
    out.addEventListener('click', async () => {
      await this.cloud.signOut();
      this.say('Signed out. Your city stays on this device.');
    });
    this.account.append(name, rename, out);
  }

  private say(text: string): void {
    this.status.textContent = text;
  }
}

/** Give up on a slow request so the dialog can say so instead of loading forever. */
function withTimeout<T>(p: Promise<T | null>, ms = 8000): Promise<T | null> {
  return Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), ms))]);
}

function input(type: string, placeholder: string, value: string): HTMLInputElement {
  const i = el('input', 'lb-input');
  i.type = type;
  i.placeholder = placeholder;
  i.value = value;
  i.setAttribute('aria-label', placeholder);
  return i;
}
