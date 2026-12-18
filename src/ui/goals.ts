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

  constructor(private game: Game) {
    this.goalsBox.append(this.popBar.row, this.flowBar.row, this.holdLine);
    this.root.append(this.title, this.blurb, this.goalsBox, this.econ);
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
    this.title.textContent = `${s.icon} ${s.name}`;
    this.blurb.textContent = p.isFinal ? s.blurb : `Reach the goals to grow into a ${next.name}.`;
    this.goalsBox.style.display = p.isFinal ? 'none' : 'block';
    this.popBar.label.textContent = '👥 Population';
    this.flowBar.label.textContent = '🚗 Traffic flow';
    this.update();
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
    const net = p.lastIncome - p.lastUpkeep;
    this.econ.textContent =
      p.lastIncome || p.lastUpkeep
        ? `Taxes +$${p.lastIncome.toFixed(0)} · Upkeep −$${p.lastUpkeep.toFixed(0)} · Net ${net >= 0 ? '+' : '−'}$${Math.abs(net).toFixed(0)} / 10s`
        : 'Fares from completed trips and taxes fund your budget.';
  }
}
