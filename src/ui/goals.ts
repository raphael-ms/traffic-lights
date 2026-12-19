import { Game } from '../game/game';
import { HOLD_TIME, STAGES } from '../game/progression';
import { el } from './dom';

/** Left panel: current stage, goals with progress bars and next unlocks. */
export class GoalsPanel {
  readonly root = el('div', 'panel goals');
  private title = el('div', 'goals-title');
  private blurb = el('div', 'goals-blurb');
  private popBar = this.bar();
  private flowBar = this.bar();
  private holdLine = el('div', 'goals-hold');
  private econ = el('div', 'goals-econ');
  private goalsBox = el('div', 'goals-list');
  private eventLine = el('div', 'goals-event');
  private suppressLine = el('div', 'goals-suppress');
  private emergencyLine = el('div', 'goals-emergency');
  /** Ranking status: shows whether this run counts and where it stands. */
  readonly rankLine = el('button', 'goals-rank');
  onRankClick: () => void = () => {};

  constructor(private game: Game) {
    this.goalsBox.append(this.popBar.row, this.flowBar.row, this.holdLine);
    this.rankLine.style.display = 'none';
    this.rankLine.addEventListener('click', () => this.onRankClick());
    this.root.append(this.title, this.blurb, this.rankLine, this.goalsBox, this.emergencyLine, this.eventLine, this.suppressLine, this.econ);
    game.progression.events.on('stageChanged', () => this.rebuild());
    this.rebuild();
  }

  private bar(): { row: HTMLElement; label: HTMLElement; value: HTMLElement; fill: HTMLElement } {
    const row = el('div', 'goal');
    const top = el('div', 'goal-top');
    const label = el('span', 'goal-label');
    const value = el('span', 'goal-value');
    top.append(label, value);
    const track = el('div', 'goal-track');
    const fill = el('div', 'goal-fill');
    track.append(fill);
    row.append(top, track);
    return { row, label, value, fill };
  }

  private rebuild(): void {
    const p = this.game.progression;
    const s = p.stage;
    const next = STAGES[p.stageIndex + 1];
    this.title.textContent = p.sandbox ? '🧪 Sandbox' : `${s.icon} ${s.name}`;
    this.blurb.textContent = p.sandbox
      ? 'Every tool unlocked and the whole map open. Build freely and watch how traffic responds.'
      : p.isFinal
        ? s.blurb
        : `Reach the goals to grow into a ${next.name}.`;
    this.goalsBox.style.display = p.isFinal ? 'none' : 'block';
    this.popBar.label.textContent = '👥 Population';
    this.flowBar.label.textContent = '🚗 Traffic flow';
    this.update();
  }

  /** Show the ranking status line; kind picks its colour. */
  setRanking(text: string, kind: 'ranked' | 'locked' | 'muted'): void {
    this.rankLine.textContent = text;
    this.rankLine.className = `goals-rank ${kind}`;
    this.rankLine.style.display = 'block';
  }

  update(): void {
    const p = this.game.progression;
    const g = p.goals();
    const popPct = Math.min(1, g.population.have / g.population.need);
    this.popBar.value.textContent = `${g.population.have} / ${g.population.need}`;
    this.popBar.fill.style.width = `${popPct * 100}%`;
    this.popBar.row.classList.toggle('done', popPct >= 1);
    const flowOk = g.flow.have >= g.flow.need;
    this.flowBar.value.textContent = `${Math.round(g.flow.have * 100)}% / ${Math.round(g.flow.need * 100)}%`;
    this.flowBar.fill.style.width = `${Math.min(1, g.flow.have / g.flow.need) * 100}%`;
    this.flowBar.row.classList.toggle('done', flowOk);
    if (g.hold > 0) {
      this.holdLine.textContent = `✨ Goals met! Advancing in ${Math.ceil(HOLD_TIME - g.hold)}s…`;
      this.holdLine.style.display = 'block';
    } else this.holdLine.style.display = 'none';
    const h = this.game.happenings.current;
    if (h) {
      const left = Math.ceil(h.endsAt - this.game.traffic.time);
      this.eventLine.textContent =
        left > 0 ? `${h.title}: ${h.arrived} arrived · crowds for ${left}s more` : `${h.title}: ${h.arrived} of ${h.requested} arrived · wrapping up`;
      this.eventLine.style.display = 'block';
    } else this.eventLine.style.display = 'none';
    const em = this.game.emergencies.current;
    if (em) {
      const took = Math.floor(this.game.traffic.time - em.calledAt);
      const late = took > em.target;
      this.emergencyLine.textContent = late ? `🚑 Ambulance running late: ${took}s (target ${em.target}s)` : `🚑 Ambulance en route: ${took}s of ${em.target}s`;
      this.emergencyLine.classList.toggle('late', late);
      this.emergencyLine.style.display = 'block';
    } else this.emergencyLine.style.display = 'none';
    const skipped = Math.round((1 - this.game.trips.demandFactor) * 100);
    if (skipped >= 5) {
      this.suppressLine.textContent = `🚫 Jams: residents are skipping ${skipped}% of car trips`;
      this.suppressLine.style.display = 'block';
    } else this.suppressLine.style.display = 'none';
    const net = p.lastIncome - p.lastUpkeep;
    this.econ.textContent =
      p.lastIncome || p.lastUpkeep
        ? `Taxes +$${p.lastIncome.toFixed(0)} · Upkeep −$${p.lastUpkeep.toFixed(0)} · Net ${net >= 0 ? '+' : '−'}$${Math.abs(net).toFixed(0)} / 10s`
        : 'Fares from completed trips and taxes fund your budget.';
  }
}
