import { World } from '../sim/world';
import { ToolController, ToolId } from '../game/tools';

interface ToolDef {
  id: ToolId;
  label: string;
  icon: string;
  key: string;
}

const TOOLS: ToolDef[] = [
  { id: 'select', label: 'Inspect', icon: '🔍', key: '1' },
  { id: 'road', label: 'Road', icon: '🛣️', key: '2' },
  { id: 'signal', label: 'Lights', icon: '🚦', key: '3' },
  { id: 'bulldoze', label: 'Bulldoze', icon: '🚜', key: '4' },
];

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** HTML overlay: top stats bar, bottom toolbar, toasts and a cursor tooltip. */
export class Hud {
  readonly root = el('div', 'hud');
  private money = el('span', 'stat-value');
  private toolbar = el('div', 'toolbar');
  private toasts = el('div', 'toasts');
  private tip = el('div', 'cursor-tip');
  private buttons = new Map<ToolId, HTMLButtonElement>();

  constructor(
    private world: World,
    private tools: ToolController,
  ) {
    const top = el('div', 'topbar');
    const moneyStat = el('div', 'stat');
    moneyStat.append(el('span', 'stat-label', 'Budget'), this.money);
    top.append(el('div', 'brand', '🚦 Traffic Lights'), moneyStat);
    this.root.append(top, this.toolbar, this.toasts, this.tip);

    for (const t of TOOLS) {
      const b = el('button', 'tool');
      b.title = `${t.label} (${t.key})`;
      b.append(el('span', 'tool-icon', t.icon), el('span', 'tool-label', t.label));
      b.addEventListener('click', () => this.selectTool(t.id));
      this.toolbar.append(b);
      this.buttons.set(t.id, b);
    }
    window.addEventListener('keydown', (e) => {
      const t = TOOLS.find((d) => d.key === e.key);
      if (t) this.selectTool(t.id);
      if (e.key === 'Escape') this.tools.cancel();
    });

    world.events.on('moneyChanged', () => this.updateMoney());
    world.events.on('message', (m) => this.toast(m.text, m.kind));
    this.updateMoney();
    this.selectTool(tools.tool);
  }

  selectTool(id: ToolId): void {
    this.tools.setTool(id);
    for (const [k, b] of this.buttons) b.classList.toggle('active', k === id);
  }

  private updateMoney(): void {
    this.money.textContent = `$${Math.floor(this.world.money).toLocaleString()}`;
    this.money.classList.toggle('negative', this.world.money < 0);
  }

  toast(text: string, kind: 'info' | 'warn' | 'good' = 'info'): void {
    const t = el('div', `toast ${kind}`, text);
    this.toasts.append(t);
    setTimeout(() => t.classList.add('fade'), 2600);
    setTimeout(() => t.remove(), 3200);
  }

  setTip(text: string, x: number, y: number): void {
    this.tip.textContent = text;
    this.tip.style.display = text ? 'block' : 'none';
    this.tip.style.transform = `translate(${x + 14}px, ${y + 14}px)`;
  }
}
