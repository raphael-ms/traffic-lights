import { City } from '../sim/city';
import { World } from '../sim/world';
import { Emitter } from '../sim/events';
import { TripStats } from '../sim/trips';

export type Unlock = 'bus' | 'roundabout' | 'oneway' | 'taxi' | 'adaptive' | 'avenue' | 'rideshare';

export interface Stage {
  name: string;
  icon: string;
  /** Side length of the buildable square. */
  area: number;
  maxLevel: number;
  /** Population needed to finish the stage. */
  population: number;
  /** Traffic flow (0..1) needed to finish the stage. */
  flow: number;
  unlocks: Unlock[];
  grant: number;
  blurb: string;
}

export const STAGES: Stage[] = [
  {
    name: 'Village',
    icon: '🏡',
    area: 16,
    maxLevel: 1,
    population: 60,
    flow: 0.6,
    unlocks: [],
    grant: 0,
    blurb: 'Connect the houses to the farm and let the village grow.',
  },
  {
    name: 'Town',
    icon: '🏘️',
    area: 26,
    maxLevel: 2,
    population: 260,
    flow: 0.6,
    unlocks: ['bus', 'roundabout', 'oneway'],
    grant: 1500,
    blurb: 'Buses, roundabouts and one-way streets unlocked! Bus stops take cars off the road; roundabouts keep junctions moving.',
  },
  {
    name: 'City',
    icon: '🏙️',
    area: 40,
    maxLevel: 3,
    population: 900,
    flow: 0.55,
    unlocks: ['taxi', 'adaptive', 'avenue'],
    grant: 4000,
    blurb: 'Avenues, taxi stands and adaptive signals unlocked. Upgrade busy corridors to avenues for double the lanes.',
  },
  {
    name: 'Metropolis',
    icon: '🌆',
    area: 56,
    maxLevel: 3,
    population: 1600,
    flow: 0.5,
    unlocks: ['rideshare'],
    grant: 8000,
    blurb: 'Ride-hail pickup zones unlocked. Keep the metropolis moving!',
  },
  {
    name: 'Megacity',
    icon: '🌃',
    area: 64,
    maxLevel: 3,
    population: Infinity,
    flow: 0.5,
    unlocks: [],
    grant: 15000,
    blurb: 'You built a megacity. Every tile is yours. How smooth can you keep it?',
  },
];

/** Seconds the goals must hold before the stage advances. */
export const HOLD_TIME = 15;
/** Economy tick length in sim seconds. */
export const ECON_PERIOD = 10;
export const TAX_PER_RESIDENT = 0.12;
export const ROAD_UPKEEP = 0.08;
export const SIGNAL_UPKEEP = 0.6;

export type ProgressEvents = {
  stageChanged: Stage;
  /** A stage reached in play (not when loading a save). */
  stageAdvanced: Stage;
};

export interface GoalStatus {
  population: { have: number; need: number };
  flow: { have: number; need: number };
  hold: number;
}

/** Tracks the current stage, applies its limits, and runs the economy. */
export class Progression {
  readonly events = new Emitter<ProgressEvents>();
  stageIndex = 0;
  /** Free-build mode: everything unlocked, no goals. */
  sandbox = false;
  readonly unlocked = new Set<Unlock>();
  private hold = 0;
  private econ = 0;
  lastIncome = 0;
  lastUpkeep = 0;

  constructor(
    private world: World,
    private city: City,
    private stats: TripStats,
  ) {
    this.apply(false);
  }

  get stage(): Stage {
    return STAGES[this.stageIndex];
  }

  get isFinal(): boolean {
    return this.stageIndex === STAGES.length - 1;
  }

  private apply(announce: boolean): void {
    const s = this.stage;
    this.world.grid.unlockCentered(s.area);
    this.city.maxLevel = s.maxLevel;
    for (const u of s.unlocks) this.unlocked.add(u);
    if (announce) {
      if (s.grant > 0) this.world.earn(s.grant);
      this.world.events.emit('message', { text: `${s.icon} Welcome to ${s.name}! ${s.blurb}`, kind: 'good' });
    }
    this.world.events.emit('areaChanged', undefined);
    this.events.emit('stageChanged', s);
    if (announce) this.events.emit('stageAdvanced', s);
  }

  goals(): GoalStatus {
    const pop = this.world.buildings.totals().residents;
    return {
      population: { have: pop, need: this.stage.population },
      flow: { have: this.stats.flow, need: this.stage.flow },
      hold: this.hold,
    };
  }

  /** Growth slows when traffic is bad and pauses past the stage's population target. */
  growthInterval(): number {
    const g = this.goals();
    if (g.population.have >= g.population.need * 1.15) return Infinity;
    const flow = this.stats.flow;
    if (flow < 0.3) return Infinity;
    // 2.5s at perfect flow, ~8s at mediocre flow.
    return 2.5 / Math.max(0.3, Math.min(1, (flow - 0.25) / 0.6));
  }

  update(dt: number): void {
    this.city.interval = this.growthInterval();
    if (!this.isFinal) {
      const g = this.goals();
      const met = g.population.have >= g.population.need && g.flow.have >= g.flow.need;
      this.hold = met ? this.hold + dt : 0;
      if (this.hold >= HOLD_TIME) this.advance();
    }
    this.econ += dt;
    if (this.econ >= ECON_PERIOD) {
      this.econ -= ECON_PERIOD;
      this.runEconomy();
    }
  }

  /** Jump to a stage without announcing it (used when loading a save). */
  setStage(index: number): void {
    this.stageIndex = Math.max(0, Math.min(STAGES.length - 1, index));
    for (let i = 0; i <= this.stageIndex; i++) for (const u of STAGES[i].unlocks) this.unlocked.add(u);
    this.hold = 0;
    this.apply(false);
  }

  /** Switch to sandbox: the final stage with every unlock and a big budget. */
  startSandbox(money = 1_000_000): void {
    this.sandbox = true;
    this.setStage(STAGES.length - 1);
    this.world.money = money;
    this.world.events.emit('moneyChanged', money);
  }

  advance(): void {
    if (this.isFinal) return;
    this.stageIndex++;
    this.hold = 0;
    this.apply(true);
  }

  private runEconomy(): void {
    let roads = 0;
    for (const t of this.world.grid.tiles) if (t === 1) roads++;
    const residents = this.world.buildings.totals().residents;
    const income = residents * TAX_PER_RESIDENT * (0.5 + 0.5 * this.stats.flow);
    const upkeep = roads * ROAD_UPKEEP + this.world.signals.size * SIGNAL_UPKEEP + this.extraUpkeep();
    this.lastIncome = income;
    this.lastUpkeep = upkeep;
    this.world.earn(income - upkeep);
  }

  /** Hook for other systems' running costs (transit). */
  extraUpkeep: () => number = () => 0;
}
