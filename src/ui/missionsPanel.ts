import { DailyMissions, describe } from '../game/missions';
import { el } from './dom';

/** "Today's missions" list for the goals panel. */
export class MissionsPanel {
  readonly root = el('div', 'missions');
  private rows: { row: HTMLElement; fill: HTMLElement; value: HTMLElement }[] = [];
  private date = '';

  constructor(private missions: DailyMissions) {
    this.render();
    this.update();
  }

  private render(): void {
    this.date = this.missions.day.date;
    this.root.replaceChildren(el('div', 'missions-title', "📅 Today's missions"));
    this.rows = this.missions.day.missions.map((m) => {
      const d = describe(m);
      const row = el('div', 'mission');
      const top = el('div', 'mission-top');
      const value = el('span', 'mission-value');
      top.append(el('span', 'mission-text', `${d.icon} ${d.text}`), value);
      const track = el('div', 'goal-track');
      const fill = el('div', 'goal-fill');
      track.append(fill);
      row.append(top, track);
      row.title = `Reward: $${m.reward.toLocaleString()}`;
      this.root.append(row);
      return { row, fill, value };
    });
  }

  update(): void {
    if (this.missions.day.date !== this.date) this.render();
    this.missions.day.missions.forEach((m, i) => {
      const r = this.rows[i];
      if (!r) return;
      r.fill.style.width = `${(m.progress / m.target) * 100}%`;
      r.row.classList.toggle('done', m.done);
      r.value.textContent = m.done ? '✓' : `+$${m.reward.toLocaleString()}`;
    });
  }
}
