import { Game } from '../game/game';
import { capacityOf } from '../sim/buildings';
import { Dir } from '../sim/grid';
import { greenWave } from '../sim/greenwave';
import { Axis } from '../sim/signal';
import { COSTS, STOP_LABEL } from '../sim/world';
import { TAXIS_PER_STAND } from '../sim/hail';
import { el } from './dom';
import { adviseJam } from '../game/advice';
import { levelOfService, LOS_LABEL } from '../sim/los';

const KIND_LABEL = { home: '🏠 Home', work: '🏢 Workplace', shop: '🛍️ Shop' } as const;

/** Side panel describing the selected tile, with signal timing controls. */
export class Inspector {
  readonly root = el('div', 'panel inspector');
  private tile: { x: number; z: number } | null = null;
  private body = el('div', 'inspector-body');
  private title = el('div', 'panel-title');
  private builtFor = '';

  constructor(private game: Game) {
    const close = el('button', 'panel-close', '×');
    close.addEventListener('click', () => this.select(null));
    const head = el('div', 'panel-head');
    head.append(this.title, close);
    this.root.append(head, this.body);
    this.root.style.display = 'none';
    game.world.events.on('signalsChanged', () => this.rebuild());
    game.world.events.on('roadsChanged', () => this.rebuild());
    game.world.events.on('stopsChanged', () => this.rebuild());
    game.world.events.on('roundaboutsChanged', () => this.rebuild());
  }

  select(tile: { x: number; z: number } | null): void {
    this.tile = tile;
    this.rebuild();
  }

  get selected(): { x: number; z: number } | null {
    return this.tile;
  }

  private rebuild(): void {
    this.builtFor = '';
    this.refresh();
  }

  /** Re-render if the selection's kind changed; otherwise just update live values. */
  refresh(): void {
    const t = this.tile;
    const w = this.game.world;
    if (!t) {
      this.root.style.display = 'none';
      return;
    }
    this.root.style.display = 'block';
    const idx = w.grid.idx(t.x, t.z);
    const b = w.buildings.at(t.x, t.z);
    const sig = w.signals.get(idx);
    const stop = w.stops.get(idx);
    const ring = w.roundabouts.has(idx);
    const key = `${sig?.mode ?? ''}:${t.x},${t.z}:${b ? b.id + ':' + b.level + ':' + b.facing : ''}:${sig ? 's' : ''}:${stop ?? ''}:${ring}:${w.grid.get(t.x, t.z)}:${w.isJunction(t.x, t.z)}`;
    if (key !== this.builtFor) {
      this.builtFor = key;
      this.body.replaceChildren();
      if (b) this.buildBuilding();
      else if (sig) this.buildSignal();
      else if (stop) this.buildStop();
      else if (ring) this.buildRoundabout();
      else if (w.isJunction(t.x, t.z)) this.buildJunction();
      else if (w.grid.isRoad(t.x, t.z)) this.buildRoad();
      else this.buildEmpty();
      if (w.isJunction(t.x, t.z)) {
        const los = this.row('Level of service', '');
        los.title = 'Average delay per vehicle, graded A (free flow) to F (failing), as in the Highway Capacity Manual';
        this.live.push(() => {
          const d = this.game.traffic.junctionDelay.get(idx);
          if (d === undefined) {
            los.textContent = 'No traffic yet';
            los.className = 'v';
            return;
          }
          const g = levelOfService(d);
          los.textContent = `${g} · ${LOS_LABEL[g]} (${d.toFixed(1)}s delay)`;
          los.className = `v los los-${g}`;
        });
      }
      if (w.grid.isRoad(t.x, t.z)) {
        this.jamLine = el('div', 'jam-advice');
        this.body.prepend(this.jamLine);
      } else this.jamLine = null;
    }
    if (this.jamLine) {
      const jam = this.game.jams.find((j) => j.tile === idx);
      if (jam) {
        const a = adviseJam(w, idx, this.game.progression.unlocked);
        this.jamLine.textContent = `🚨 Bottleneck: ${jam.vehicles} stuck here. Suggestion: ${a.tip}.`;
        this.jamLine.style.display = 'block';
      } else this.jamLine.style.display = 'none';
    }
    this.updateLive();
  }

  private row(label: string, value: string, cls = ''): HTMLElement {
    const r = el('div', 'kv');
    r.append(el('span', 'k', label), el('span', `v ${cls}`, value));
    this.body.append(r);
    return r.lastChild as HTMLElement;
  }

  private live: Array<() => void> = [];
  private jamLine: HTMLElement | null = null;

  private updateLive(): void {
    for (const f of this.live) f();
  }

  private vehiclesOn(idx: number): number {
    let n = 0;
    for (const v of this.game.traffic.vehicles) if (v.path[v.k] === idx) n++;
    return n;
  }

  /** Vehicles stopped on the tiles leading into this junction. */
  private waitingAt(idx: number): number {
    let n = 0;
    for (const v of this.game.traffic.vehicles) {
      if (v.v > 0.1 || v.k + 1 >= v.path.length) continue;
      if (v.path[v.k + 1] === idx || (v.k + 2 < v.path.length && v.path[v.k + 2] === idx)) n++;
    }
    return n;
  }

  private buildBuilding(): void {
    const t = this.tile!;
    const b = this.game.world.buildings.at(t.x, t.z)!;
    this.live = [];
    this.title.textContent = KIND_LABEL[b.kind];
    this.row('Density', '★'.repeat(b.level) + '☆'.repeat(3 - b.level));
    this.row(b.kind === 'home' ? 'Residents' : 'Jobs', String(capacityOf(b)));
    if (b.facing === -1) this.row('Road access', 'Not connected', 'bad');
    else this.row('Road access', 'Connected', 'good');
  }

  private buildSignal(): void {
    const w = this.game.world;
    const t = this.tile!;
    const idx = w.grid.idx(t.x, t.z);
    const sig = w.signals.get(idx)!;
    this.title.textContent = '🚦 Signalized junction';
    this.game.tutorialFlags.add('inspectedJunction');
    const state = this.row('Now', '');
    const queue = this.row('Waiting', '');
    const cycle = this.row('Cycle', '');
    const adaptiveOk = this.game.progression.unlocked.has('adaptive');
    const modes = el('div', 'seg');
    for (const m of ['fixed', 'adaptive'] as const) {
      const b = el('button', `seg-btn${sig.mode === m ? ' active' : ''}`, m === 'fixed' ? '⏱ Fixed' : '🧠 Adaptive');
      if (m === 'adaptive' && !adaptiveOk) {
        b.disabled = true;
        b.title = 'Adaptive signals unlock in the City';
      }
      b.addEventListener('click', () => {
        sig.mode = m;
        this.rebuild();
      });
      modes.append(b);
    }
    this.body.append(modes);
    this.body.append(
      el(
        'p',
        'hint',
        sig.mode === 'adaptive'
          ? 'Detects waiting cars: ends a green early when its road is empty and holds it when nobody else is waiting. Sliders set the maximum green.'
          : 'Runs each green for a set time. Give the busier road more green.',
      ),
    );
    const labels: Record<Axis, string> = { 0: '↕ North–South green', 1: '↔ East–West green' };
    for (const axis of [0, 1] as Axis[]) {
      const wrap = el('label', 'slider');
      const lab = el('span', '', sig.mode === 'adaptive' ? labels[axis].replace('green', 'max green') : labels[axis]);
      const val = el('span', 'slider-val', `${sig.green[axis]}s`);
      const input = el('input');
      input.type = 'range';
      input.min = '3';
      input.max = '30';
      input.value = String(sig.green[axis]);
      input.addEventListener('input', () => {
        sig.setGreen(axis, Number(input.value));
        val.textContent = `${sig.green[axis]}s`;
      });
      const top = el('div', 'slider-top');
      top.append(lab, val);
      wrap.append(top, input);
      this.body.append(wrap);
    }
    if (sig.mode === 'fixed') this.buildGreenWave(t.x, t.z);
    const rm = el('button', 'btn danger', `Remove lights (+$${Math.floor(COSTS.signal / 2)})`);
    rm.addEventListener('click', () => w.removeSignal(t.x, t.z));
    this.body.append(rm);
    this.live = [
      () => {
        const s = sig.state();
        state.textContent = `${s.axis === 0 ? '↕' : '↔'} ${s.light}`;
        state.className = `v light-${s.light}`;
        queue.textContent = `${this.waitingAt(idx)} vehicles`;
        cycle.textContent = sig.mode === 'adaptive' ? `≤ ${sig.cycle}s · demand ↕${sig.demand[0]} ↔${sig.demand[1]}` : `${sig.cycle}s`;
      },
    ];
  }

  /** Buttons that time the lights downstream as a green wave in one direction. */
  private buildGreenWave(x: number, z: number): void {
    const w = this.game.world;
    const head = el('div', 'slider-top');
    head.append(el('span', '', '🌊 Green wave'));
    this.body.append(head);
    const row = el('div', 'seg');
    const arrows: [Dir, string, string][] = [
      [0, '↑', 'north'],
      [1, '→', 'east'],
      [2, '↓', 'south'],
      [3, '←', 'west'],
    ];
    for (const [dir, arrow, name] of arrows) {
      const b = el('button', 'seg-btn', arrow);
      b.title = `Time the lights to the ${name} so cars leaving here on green keep getting green`;
      b.addEventListener('click', () => {
        const r = greenWave(w, x, z, dir);
        let text =
          r.coordinated === 0
            ? `No fixed-time lights to the ${name} on this road`
            : `Green wave ${arrow}: ${r.coordinated} light${r.coordinated === 1 ? '' : 's'} retimed`;
        if (r.skippedAdaptive > 0) text += ` (${r.skippedAdaptive} adaptive skipped)`;
        w.events.emit('message', { text, kind: r.coordinated === 0 ? 'warn' : 'good' });
        if (r.coordinated > 0) this.game.tutorialFlags.add('greenWave');
      });
      row.append(b);
    }
    this.body.append(row);
    this.body.append(el('p', 'hint', 'Copies these green times to the lights further along the road and staggers them, so a platoon of cars meets green after green.'));
  }

  private buildStop(): void {
    const w = this.game.world;
    const t = this.tile!;
    const idx = w.grid.idx(t.x, t.z);
    const kind = w.stops.get(idx)!;
    const icons = { bus: '🚏', taxi: '🚕', rideshare: '📱' } as const;
    this.title.textContent = `${icons[kind]} ${STOP_LABEL[kind]}`;
    if (kind === 'bus') {
      const line = this.game.transit.lines.find((l) => l.stops.includes(idx));
      this.row('Line', line ? `${line.stops.length} stops · ${line.buses} buses` : 'Needs another stop on this network', line ? '' : 'bad');
      const waiting = this.row('Waiting', '');
      const riders = this.row('Riders (all lines)', '');
      this.body.append(el('p', 'hint', 'Residents within 3 tiles of two stops on the same line may ride instead of driving.'));
      this.live = [
        () => {
          waiting.textContent = String(this.game.transit.waitingAt(idx));
          riders.textContent = String(this.game.transit.stats.riders);
        },
      ];
    } else if (kind === 'taxi') {
      const idle = this.row('Taxis at stand', '');
      const rides = this.row('Taxi rides (all)', '');
      this.body.append(el('p', 'hint', 'Taxis pick up residents within 6 tiles, then come back to the nearest stand.'));
      this.live = [
        () => {
          idle.textContent = `${this.game.hail.idle.get(idx) ?? 0} / ${TAXIS_PER_STAND}`;
          rides.textContent = String(this.game.hail.stats.taxiRides);
        },
      ];
    } else {
      const rides = this.row('Ride-hail trips (all)', '');
      this.body.append(el('p', 'hint', 'Ride-hail drivers pick up and drop off here instead of double-parking in the lane nearby.'));
      this.live = [() => (rides.textContent = String(this.game.hail.stats.rideshareRides))];
    }
    const rm = el('button', 'btn danger', `Remove (+$${Math.floor(COSTS[kind] / 2)})`);
    rm.addEventListener('click', () => w.removeStop(t.x, t.z));
    this.body.append(rm);
  }

  private buildRoundabout(): void {
    const w = this.game.world;
    const t = this.tile!;
    const idx = w.grid.idx(t.x, t.z);
    this.title.textContent = '⭕ Roundabout';
    this.game.tutorialFlags.add('inspectedJunction');
    this.body.append(el('p', 'hint', 'Cars yield to traffic already circulating. Movements that do not cross can go together, so right turns flow freely.'));
    const queue = this.row('Waiting', '');
    const rm = el('button', 'btn danger', `Remove roundabout (+$${Math.floor(COSTS.roundabout / 2)})`);
    rm.addEventListener('click', () => w.removeRoundabout(t.x, t.z));
    this.body.append(rm);
    this.live = [() => (queue.textContent = `${this.waitingAt(idx)} vehicles`)];
  }

  private buildJunction(): void {
    const w = this.game.world;
    const t = this.tile!;
    const idx = w.grid.idx(t.x, t.z);
    this.title.textContent = '✚ Junction';
    this.game.tutorialFlags.add('inspectedJunction');
    this.body.append(el('p', 'hint', 'Unsignalized: drivers take turns, one approach at a time. Busy junctions jam quickly.'));
    const queue = this.row('Waiting', '');
    const add = el('button', 'btn', `Add traffic lights ($${COSTS.signal})`);
    add.addEventListener('click', () => w.placeSignal(t.x, t.z));
    this.body.append(add);
    this.live = [() => (queue.textContent = `${this.waitingAt(idx)} vehicles`)];
  }

  private buildRoad(): void {
    const w = this.game.world;
    const t = this.tile!;
    const idx = w.grid.idx(t.x, t.z);
    this.title.textContent = w.avenues.has(idx) ? '🛤️ Avenue (2 lanes each way)' : '🛣️ Road';
    const n = this.row('Vehicles here', '');
    this.live = [() => (n.textContent = String(this.vehiclesOn(idx)))];
  }

  private buildEmpty(): void {
    const t = this.tile!;
    this.title.textContent = this.game.world.grid.isUnlocked(t.x, t.z) ? '🌱 Empty lot' : '🔒 Locked land';
    this.live = [];
    this.body.append(
      el('p', 'hint', this.game.world.grid.isUnlocked(t.x, t.z) ? 'Buildings grow on lots next to roads.' : 'Grow the city to unlock more land.'),
    );
  }
}
