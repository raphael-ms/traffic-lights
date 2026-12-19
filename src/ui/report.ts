import { ACHIEVEMENTS, Achievements } from '../game/achievements';
import { History, ModeSplit, Sample } from '../game/history';
import { LOS_LABEL, levelOfService } from '../sim/los';
import { LOS_COLORS } from '../render/losBadges';
import { el } from './dom';

interface Chart {
  key: keyof Omit<Sample, 't'>;
  label: string;
  color: string;
  format: (v: number) => string;
  /** Fixed y-range, or null to fit the data. */
  range: [number, number] | null;
}

const CHARTS: Chart[] = [
  { key: 'flow', label: 'Traffic flow', color: '#27ae60', format: (v) => `${Math.round(v * 100)}%`, range: [0, 1] },
  { key: 'population', label: 'Population', color: '#2f80ed', format: (v) => Math.round(v).toLocaleString(), range: null },
  { key: 'vehicles', label: 'Vehicles on the road', color: '#e67e22', format: (v) => String(Math.round(v)), range: null },
  { key: 'money', label: 'Budget', color: '#8e44ad', format: (v) => `$${Math.round(v).toLocaleString()}`, range: null },
];

const MODES: { key: keyof ModeSplit; label: string; color: string }[] = [
  { key: 'car', label: '🚗 Car', color: '#e67e22' },
  { key: 'bus', label: '🚌 Bus', color: '#2f80ed' },
  { key: 'taxi', label: '🚕 Taxi', color: '#f2c94c' },
  { key: 'rideshare', label: '📱 Ride-hail', color: '#9b51e0' },
  { key: 'walk', label: '🚶 Walk', color: '#27ae60' },
];

/** Traffic engineer's report: stat sparklines and the trip mode split. */
export class ReportPanel {
  readonly root = el('div', 'panel report');
  private canvases: HTMLCanvasElement[] = [];
  private values: HTMLElement[] = [];
  private bar = el('div', 'mode-bar');
  private legend = el('div', 'mode-legend');
  private visible = false;
  private worstBox = el('div', 'worst');
  /** Junction tiles with their average delay; set by the host. */
  junctions: () => [number, number][] = () => [];
  /** Tile coordinates for a junction, for labels. */
  describe: (tile: number) => string = (t) => String(t);
  onJump: (tile: number) => void = () => {};
  /** Emergency response summary line; set by the host. */
  emergencies: () => string = () => '';
  private emergencyBox = el('div', 'report-emergency');
  private badgeTitle = el('div', 'help-section');
  private badges = el('div', 'badges');

  constructor(
    private history: History,
    private achievements?: Achievements,
  ) {
    const head = el('div', 'panel-head');
    const close = el('button', 'panel-close', '×');
    close.addEventListener('click', () => this.toggle(false));
    head.append(el('div', 'panel-title', '📊 City report'), close);
    this.root.append(head);
    for (const c of CHARTS) {
      const row = el('div', 'chart');
      const top = el('div', 'chart-top');
      const value = el('span', 'chart-value');
      top.append(el('span', 'chart-label', c.label), value);
      const canvas = el('canvas', 'chart-canvas');
      canvas.width = 520;
      canvas.height = 80;
      row.append(top, canvas);
      this.root.append(row);
      this.canvases.push(canvas);
      this.values.push(value);
    }
    this.root.append(el('div', 'help-section', 'How people get around'), this.bar, this.legend);
    this.root.append(el('div', 'help-section', 'Slowest junctions'), this.worstBox);
    this.root.append(el('div', 'help-section', '🚑 Emergency response'), this.emergencyBox);
    if (achievements) this.root.append(this.badgeTitle, this.badges);
    this.root.style.display = 'none';
  }

  toggle(force?: boolean): void {
    this.visible = force ?? !this.visible;
    this.root.style.display = this.visible ? 'block' : 'none';
    if (this.visible) this.update();
  }

  update(): void {
    if (!this.visible) return;
    const s = this.history.samples;
    CHARTS.forEach((c, i) => {
      const last = s[s.length - 1];
      this.values[i].textContent = last ? c.format(last[c.key]) : '–';
      this.draw(this.canvases[i], s.map((x) => x[c.key]), c);
    });
    this.updateBadges();
    this.updateWorst();
    this.emergencyBox.textContent = this.emergencies();
    const m = this.history.modes();
    const total = MODES.reduce((n, x) => n + m[x.key], 0) || 1;
    this.bar.replaceChildren(
      ...MODES.filter((x) => m[x.key] > 0).map((x) => {
        const seg = el('div', 'mode-seg');
        seg.style.width = `${(m[x.key] / total) * 100}%`;
        seg.style.background = x.color;
        seg.title = `${x.label}: ${m[x.key]}`;
        return seg;
      }),
    );
    this.legend.replaceChildren(
      ...MODES.map((x) => {
        const item = el('span', 'mode-item');
        const dot = el('span', 'mode-dot');
        dot.style.background = x.color;
        item.append(dot, `${x.label} ${Math.round((m[x.key] / total) * 100)}%`);
        return item;
      }),
    );
  }

  private updateWorst(): void {
    const worst = this.junctions()
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    if (worst.length === 0) {
      this.worstBox.replaceChildren(el('p', 'hint', 'No junction traffic yet.'));
      return;
    }
    this.worstBox.replaceChildren(
      ...worst.map(([tile, delay]) => {
        const g = levelOfService(delay);
        const row = el('button', 'worst-row');
        const badge = el('span', 'worst-badge', g);
        badge.style.background = LOS_COLORS[g];
        row.append(badge, el('span', 'worst-name', `${this.describe(tile)} · ${LOS_LABEL[g]}`), el('span', 'worst-delay', `${delay.toFixed(1)}s`));
        row.title = 'Show on the map';
        row.addEventListener('click', () => this.onJump(tile));
        return row;
      }),
    );
  }

  private updateBadges(): void {
    const a = this.achievements;
    if (!a) return;
    this.badgeTitle.textContent = `🏆 Achievements ${a.earned.size} / ${ACHIEVEMENTS.length}`;
    if (this.badges.childElementCount === ACHIEVEMENTS.length && this.badges.dataset.n === String(a.earned.size)) return;
    this.badges.dataset.n = String(a.earned.size);
    this.badges.replaceChildren(
      ...ACHIEVEMENTS.map((x) => {
        const got = a.earned.has(x.id);
        const b = el('div', `badge${got ? ' got' : ''}`, x.icon);
        b.title = `${x.name}: ${x.hint}${got ? ' ✓' : ''}`;
        return b;
      }),
    );
  }

  private draw(canvas: HTMLCanvasElement, data: number[], c: Chart): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = '#eef1f4';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(0, (h * i) / 4);
      ctx.lineTo(w, (h * i) / 4);
      ctx.stroke();
    }
    if (data.length < 2) return;
    let [lo, hi] = c.range ?? [Math.min(...data), Math.max(...data)];
    if (hi - lo < 1e-6) hi = lo + 1;
    const pad = 6;
    const x = (i: number) => (i / (data.length - 1)) * w;
    const y = (v: number) => h - pad - ((v - lo) / (hi - lo)) * (h - 2 * pad);
    ctx.beginPath();
    data.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fillStyle = `${c.color}22`;
    ctx.fill();
    ctx.beginPath();
    data.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
    ctx.strokeStyle = c.color;
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
}
