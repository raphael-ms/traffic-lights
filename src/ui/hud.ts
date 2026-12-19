import { Game } from '../game/game';
import { ToolController, ToolId } from '../game/tools';
import { el } from './dom';
import { adviseJam } from '../game/advice';
import { STAGES, Unlock } from '../game/progression';
import { PERIOD_LABEL } from '../sim/clock';

interface ToolDef {
  id: ToolId;
  label: string;
  icon: string;
  key: string;
  unlock?: Unlock;
}

const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Inspect', icon: '🔍', key: '1' },
  { id: 'road', label: 'Road', icon: '🛣️', key: '2' },
  { id: 'avenue', label: 'Avenue', icon: '🛤️', key: '8', unlock: 'avenue' },
  { id: 'oneway', label: 'One-way', icon: '⬆️', key: '9', unlock: 'oneway' },
  { id: 'signal', label: 'Lights', icon: '🚦', key: '3' },
  { id: 'roundabout', label: 'Roundabout', icon: '⭕', key: '7', unlock: 'roundabout' },
  { id: 'bus', label: 'Bus stop', icon: '🚏', key: '4', unlock: 'bus' },
  { id: 'taxi', label: 'Taxi stand', icon: '🚕', key: '5', unlock: 'taxi' },
  { id: 'rideshare', label: 'Ride-hail', icon: '📱', key: '6', unlock: 'rideshare' },
  { id: 'bulldoze', label: 'Bulldoze', icon: '🚜', key: '0' },
];

const SPEEDS = [
  { speed: 0, label: '⏸', key: ' ' },
  { speed: 1, label: '▶', key: '' },
  { speed: 2, label: '▶▶', key: '' },
  { speed: 4, label: '▶▶▶', key: '' },
];

/** HTML overlay: top stats bar, bottom toolbar, toasts and a cursor tooltip. */
export class Hud {
  readonly root = el('div', 'hud');
  private stats: Record<string, HTMLElement> = {};
  private toolbar = el('div', 'toolbar');
  private toasts = el('div', 'toasts');
  private tip = el('div', 'cursor-tip');
  private buttons = new Map<ToolId, HTMLButtonElement>();
  private speedButtons: HTMLButtonElement[] = [];
  private lastSpeed = 1;
  readonly topbar = el('div', 'topbar');
  onNewGame: () => void = () => {};
  onSave: () => void = () => {};
  onHelp: () => void = () => {};
  onReport: () => void = () => {};
  onToggleMute: () => void = () => {};
  onUndo: () => void = () => {};
  private muteBtn!: HTMLButtonElement;
  onToggleHeatmap: () => void = () => {};
  onJamClick: (tile: number) => void = () => {};
  private heatBtn!: HTMLButtonElement;
  private menu!: HTMLElement;
  private lastJamToast = -Infinity;
  private knownJams = new Set<number>();

  constructor(
    private game: Game,
    private tools: ToolController,
  ) {
    this.topbar.append(el('div', 'brand', '🚦 Traffic Lights'));
    this.addStat('time', 'Day 1');
    this.addStat('money', 'Budget');
    this.addStat('pop', 'Population');
    this.addStat('jobs', 'Jobs');
    this.addStat('cars', 'Vehicles');
    this.addStat('flow', 'Traffic flow');

    const speed = el('div', 'speed panel');
    SPEEDS.forEach((s, i) => {
      const b = el('button', 'speed-btn', s.label);
      b.title = s.speed === 0 ? 'Pause (Space)' : `${s.speed}× speed`;
      b.addEventListener('click', () => this.setSpeed(s.speed));
      this.speedButtons[i] = b;
      speed.append(b);
    });
    this.topbar.append(speed);
    const menu = el('div', 'speed panel menu');
    const save = el('button', 'speed-btn', '💾');
    save.title = 'Save now (the game also autosaves)';
    save.addEventListener('click', () => this.onSave());
    const fresh = el('button', 'speed-btn', '↺ New');
    fresh.title = 'Start a new game';
    fresh.addEventListener('click', () => this.onNewGame());
    this.heatBtn = el('button', 'speed-btn', '🌡 Traffic');
    this.heatBtn.title = 'Traffic heatmap (T)';
    this.heatBtn.addEventListener('click', () => this.onToggleHeatmap());
    const help = el('button', 'speed-btn', '?');
    help.title = 'How to play (?)';
    help.addEventListener('click', () => this.onHelp());
    const report = el('button', 'speed-btn', '📊');
    report.title = 'City report (R)';
    report.addEventListener('click', () => this.onReport());
    this.muteBtn = el('button', 'speed-btn', '🔊');
    this.muteBtn.addEventListener('click', () => this.onToggleMute());
    this.setMuted(false);
    const undoBtn = el('button', 'speed-btn', '↩️');
    undoBtn.title = 'Undo last build (Ctrl/⌘+Z)';
    undoBtn.addEventListener('click', () => this.onUndo());
    menu.append(this.heatBtn, report, undoBtn, this.muteBtn, save, fresh, help);
    this.menu = menu;
    this.topbar.append(menu);
    this.root.append(this.topbar, this.toolbar, this.toasts, this.tip);

    for (const t of TOOLS) {
      const b = el('button', 'tool');
      b.title = `${t.label} (${t.key})`;
      b.append(el('span', 'tool-icon', t.icon), el('span', 'tool-label', t.label));
      b.addEventListener('click', () => this.selectTool(t.id));
      this.toolbar.append(b);
      this.buttons.set(t.id, b);
    }
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      const t = TOOLS.find((d) => d.key === e.key);
      if (t && this.isUnlocked(t)) this.selectTool(t.id);
      if (e.key === 'Escape') this.tools.cancel();
      if (e.key === 't' || e.key === 'T') this.onToggleHeatmap();
      if (e.key === 'r' || e.key === 'R') this.onReport();
      if (e.key === 'm' || e.key === 'M') this.onToggleMute();
      if (e.key === ' ') {
        e.preventDefault();
        this.setSpeed(this.game.speed === 0 ? this.lastSpeed : 0);
      }
    });

    game.world.events.on('message', (m) => this.toast(m.text, m.kind));
    game.progression.events.on('stageChanged', () => this.refreshLocks());
    this.refreshLocks();
    this.selectTool(tools.tool);
    this.setSpeed(1);
    this.update();
  }

  private addStat(key: string, label: string): void {
    const s = el('div', 'stat');
    const v = el('span', 'stat-value');
    s.append(el('span', 'stat-label', label), v);
    this.stats[key] = v;
    this.topbar.append(s);
  }

  setSpeed(speed: number): void {
    if (speed > 0) this.lastSpeed = speed;
    this.game.speed = speed;
    SPEEDS.forEach((s, i) => this.speedButtons[i].classList.toggle('active', s.speed === speed));
  }

  private isUnlocked(t: ToolDef): boolean {
    return !t.unlock || this.game.progression.unlocked.has(t.unlock);
  }

  private refreshLocks(): void {
    for (const t of TOOLS) {
      const b = this.buttons.get(t.id)!;
      const ok = this.isUnlocked(t);
      b.disabled = !ok;
      if (!ok) {
        const stage = STAGES.find((s) => s.unlocks.includes(t.unlock!));
        b.title = `${t.label}: unlocks at ${stage?.name ?? 'a later stage'}`;
      } else b.title = `${t.label} (${t.key})`;
    }
  }

  /** Mark the tools a stage unlocked as new until the player tries them. */
  markNew(unlocks: readonly string[]): void {
    for (const t of TOOLS) if (t.unlock && unlocks.includes(t.unlock)) this.buttons.get(t.id)!.classList.add('fresh');
  }

  selectTool(id: ToolId): void {
    this.tools.setTool(id);
    this.buttons.get(id)?.classList.remove('fresh');
    for (const [k, b] of this.buttons) b.classList.toggle('active', k === id);
  }

  /** Refresh live stats; call a few times per second. */
  update(): void {
    const w = this.game.world;
    const t = w.buildings.totals();
    const flow = this.game.trips.stats.flow;
    const clock = this.game.clock;
    const period = PERIOD_LABEL[clock.period];
    const space = period.indexOf(' ');
    const icon = this.game.weather.intensity > 0.3 ? (this.game.weather.snow ? '❄️' : '🌧️') : period.slice(0, space);
    this.stats.time.textContent = `${clock.label()} ${icon}`;
    (this.stats.time.previousSibling as HTMLElement).textContent = `Day ${clock.day} · ${period.slice(space + 1)}`;
    this.stats.money.textContent = `$${Math.floor(w.money).toLocaleString()}`;
    this.stats.money.classList.toggle('negative', w.money < 0);
    this.stats.pop.textContent = t.residents.toLocaleString();
    this.stats.jobs.textContent = t.jobs.toLocaleString();
    this.stats.cars.textContent = String(this.game.traffic.vehicles.length);
    this.stats.flow.textContent = `${Math.round(flow * 100)}%`;
    this.stats.flow.className = `stat-value ${flow > 0.7 ? 'good' : flow > 0.45 ? 'ok' : 'bad'}`;
  }

  /** Add a button to the top menu, before the help button. */
  addMenuButton(label: string, title: string, onClick: () => void): HTMLButtonElement {
    const b = el('button', 'speed-btn', label);
    b.title = title;
    b.addEventListener('click', onClick);
    this.menu.insertBefore(b, this.menu.lastElementChild);
    return b;
  }

  setMuted(muted: boolean): void {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
    this.muteBtn.title = muted ? 'Unmute sound (M)' : 'Mute sound (M)';
  }

  setHeatmap(on: boolean): void {
    this.heatBtn.classList.toggle('active', on);
  }

  /** Announce new jam hotspots (rate-limited); clicking the toast jumps to it. */
  reportJams(tiles: number[], now: number): void {
    const fresh = tiles.filter((t) => !this.knownJams.has(t));
    this.knownJams = new Set(tiles);
    if (fresh.length === 0 || now - this.lastJamToast < 20) return;
    this.lastJamToast = now;
    const a = adviseJam(this.game.world, fresh[0], this.game.progression.unlocked);
    const t = this.toast(`🚨 Jam at ${a.place}: ${a.tip}. Click to look`, 'warn', 7000);
    t.classList.add('clickable');
    t.addEventListener('click', () => this.onJamClick(fresh[0]));
  }

  toast(text: string, kind: 'info' | 'warn' | 'good' = 'info', ms = 2600): HTMLElement {
    const t = el('div', `toast ${kind}`, text);
    this.toasts.append(t);
    // Keep the stack short: drop the oldest when messages arrive in a burst.
    while (this.toasts.childElementCount > 4) this.toasts.firstElementChild?.remove();
    setTimeout(() => t.classList.add('fade'), ms);
    setTimeout(() => t.remove(), ms + 600);
    return t;
  }

  setTip(text: string, x: number, y: number): void {
    this.tip.textContent = text;
    this.tip.style.display = text ? 'block' : 'none';
    this.tip.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
  }
}
