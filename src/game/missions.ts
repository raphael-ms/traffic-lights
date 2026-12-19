import { Rng } from '../sim/rng';

/** A counter missions watch, read from the game each update. */
export type MissionKind = 'trips' | 'ambulance' | 'flow' | 'signals' | 'riders' | 'taxi' | 'income' | 'walk';

export interface MissionDef {
  kind: MissionKind;
  icon: string;
  /** Label with {n} for the target. */
  text: string;
  /** Possible targets, scaled by the city's stage. */
  targets: number[];
  reward: number;
  /** Lowest stage at which it can be picked. */
  minStage: number;
  /** Feature needed, if any. */
  needs?: 'bus' | 'taxi';
}

export const MISSIONS: MissionDef[] = [
  { kind: 'trips', icon: '🧳', text: 'Complete {n} trips', targets: [150, 400, 900, 1800, 3000], reward: 400, minStage: 0 },
  { kind: 'flow', icon: '🚦', text: 'Keep traffic flow above 75% for {n} seconds', targets: [60, 90, 120, 150, 180], reward: 500, minStage: 0 },
  { kind: 'signals', icon: '🚥', text: 'Install {n} new traffic lights', targets: [1, 2, 3, 4, 5], reward: 300, minStage: 0 },
  { kind: 'income', icon: '💵', text: 'Collect ${n} in fares', targets: [300, 800, 2000, 4000, 8000], reward: 350, minStage: 0 },
  { kind: 'walk', icon: '🚶', text: 'Have {n} residents walk instead of drive', targets: [20, 60, 150, 300, 500], reward: 300, minStage: 0 },
  { kind: 'ambulance', icon: '🚑', text: 'Get {n} ambulances there on time', targets: [1, 1, 2, 3, 4], reward: 600, minStage: 1 },
  { kind: 'riders', icon: '🚌', text: 'Carry {n} bus passengers', targets: [30, 30, 100, 250, 500], reward: 450, minStage: 1, needs: 'bus' },
  { kind: 'taxi', icon: '🚕', text: 'Complete {n} taxi rides', targets: [10, 10, 10, 40, 80], reward: 450, minStage: 2, needs: 'taxi' },
];

export const MISSIONS_PER_DAY = 3;
const KEY = 'traffic-lights:missions';

export interface Mission {
  kind: MissionKind;
  target: number;
  progress: number;
  reward: number;
  done: boolean;
}

export interface MissionDay {
  /** Local date, YYYY-MM-DD. */
  date: string;
  missions: Mission[];
}

export function dateKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Seed from a date so every player gets the same missions on the same day. */
function seedOf(date: string): number {
  let h = 2166136261;
  for (const c of date) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Today's missions for a city at `stage`, with the features it has unlocked. */
export function pickMissions(date: string, stage: number, has: (f: 'bus' | 'taxi') => boolean): Mission[] {
  const rng = new Rng(seedOf(date));
  const pool = MISSIONS.filter((m) => stage >= m.minStage && (!m.needs || has(m.needs)));
  const out: Mission[] = [];
  while (out.length < MISSIONS_PER_DAY && pool.length > 0) {
    const def = pool.splice(rng.int(pool.length), 1)[0];
    const target = def.targets[Math.min(stage, def.targets.length - 1)];
    out.push({ kind: def.kind, target, progress: 0, reward: def.reward * (1 + stage), done: false });
  }
  return out;
}

export function describe(m: Mission): { icon: string; text: string } {
  const def = MISSIONS.find((d) => d.kind === m.kind)!;
  return { icon: def.icon, text: def.text.replace('{n}', m.target.toLocaleString()) };
}

/** Counters the missions read; the host fills these in from the game. */
export type MissionCounters = Record<Exclude<MissionKind, 'flow'>, number> & { flowOk: boolean };

/**
 * Tracks today's missions. Progress grows by how much each counter rose
 * since the last update, so reloading (which resets some counters) never
 * counts twice. Missions and progress are kept per day in local storage.
 */
export class DailyMissions {
  day: MissionDay;
  private last: Partial<Record<MissionKind, number>> = {};
  onComplete: (m: Mission) => void = () => {};

  constructor(
    private stage: () => number,
    private has: (f: 'bus' | 'taxi') => boolean,
    private store: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage(),
    private today: () => string = () => dateKey(),
  ) {
    this.day = this.load() ?? this.fresh();
  }

  private fresh(): MissionDay {
    return { date: this.today(), missions: pickMissions(this.today(), this.stage(), this.has) };
  }

  private load(): MissionDay | null {
    try {
      const raw = this.store?.getItem(KEY);
      const d = raw ? (JSON.parse(raw) as MissionDay) : null;
      return d && d.date === this.today() && Array.isArray(d.missions) ? d : null;
    } catch {
      return null;
    }
  }

  private save(): void {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.day));
    } catch {
      /* keep in memory */
    }
  }

  /** Call about once a second with the current counters and the seconds since the last call. */
  update(c: MissionCounters, dt: number): void {
    if (this.day.date !== this.today()) {
      this.day = this.fresh();
      this.last = {};
    }
    let changed = false;
    for (const m of this.day.missions) {
      if (m.done) continue;
      let gain = 0;
      if (m.kind === 'flow') gain = c.flowOk ? dt : 0;
      else {
        const now = c[m.kind];
        const before = this.last[m.kind];
        // Counters can drop (a reload, a bulldozed signal): only rises count.
        gain = before === undefined ? 0 : Math.max(0, now - before);
      }
      if (gain > 0) {
        m.progress = Math.min(m.target, m.progress + gain);
        changed = true;
        if (m.progress >= m.target) {
          m.done = true;
          this.onComplete(m);
        }
      }
    }
    for (const k of Object.keys(c) as (keyof MissionCounters)[]) if (k !== 'flowOk') this.last[k] = c[k];
    if (changed) this.save();
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}
