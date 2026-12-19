import { DAY_LENGTH } from '../sim/clock';
import { STAGES } from './progression';

/** What a campaign run reports to the leaderboard. */
export interface RunSummary {
  id: string;
  /** Highest stage reached (index into STAGES). */
  stage: number;
  /** Sim seconds into the run when that stage was reached. */
  simSeconds: number;
  /** Sim seconds at which each stage was reached; index 0 is always 0. */
  stageTimes: number[];
  population: number;
  flow: number;
}

/** A leaderboard row as the server returns it. */
export interface RankedRun {
  player_name: string;
  stage: number;
  sim_seconds: number;
  population: number;
  user_id?: string;
}

export function newRunId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  // RFC 4122 v4 from Math.random, for old browsers and tests.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Identity and stage timeline of the current campaign; sandbox games have none. */
export class RunTracker {
  id: string = newRunId();
  stageTimes: number[] = [0];

  /** Note the sim time a stage was first reached. */
  reach(stage: number, simSeconds: number): void {
    if (stage <= 0 || this.stageTimes[stage] !== undefined) return;
    // A stage can't be reached before the one below it.
    const floor = this.stageTimes[stage - 1] ?? 0;
    this.stageTimes[stage] = Math.max(floor, Math.round(simSeconds));
  }

  /** Restore from a save; saves made before runs existed start a fresh timeline at their stage. */
  restore(id: string | undefined, times: number[] | undefined, stage: number, simSeconds: number): void {
    if (id) this.id = id;
    this.stageTimes = Array.isArray(times) && times.length > 0 ? times.map((t) => Math.max(0, Math.round(t))) : [0];
    for (let s = 1; s <= stage; s++) this.reach(s, simSeconds);
  }

  get stage(): number {
    return this.stageTimes.length - 1;
  }

  summary(population: number, flow: number): RunSummary {
    return {
      id: this.id,
      stage: this.stage,
      simSeconds: this.stageTimes[this.stage],
      stageTimes: [...this.stageTimes],
      population: Math.round(population),
      flow: Math.round(flow * 1000) / 1000,
    };
  }
}

/** Only runs that left the village are worth ranking. */
export function isRankable(r: RunSummary): boolean {
  return r.stage >= 1 && r.stage < STAGES.length;
}

/** Leaderboard order: higher stage first, then fewer days to reach it, then bigger population. */
export function compareRuns(a: RankedRun, b: RankedRun): number {
  return b.stage - a.stage || a.sim_seconds - b.sim_seconds || b.population - a.population;
}

/** "3.4 days" from sim seconds. */
export function formatDays(simSeconds: number): string {
  const d = simSeconds / DAY_LENGTH;
  return `${d < 10 ? d.toFixed(1) : Math.round(d)} day${d === 1 ? '' : 's'}`;
}

/**
 * Days ahead (negative) or behind (positive) another run's split at a stage,
 * or null when either run has no time for it.
 */
export function splitDelta(mine: number[], theirs: number[], stage: number): number | null {
  if (stage <= 0) return null;
  const a = mine[stage];
  const b = theirs[stage];
  if (a === undefined || b === undefined) return null;
  return (a - b) / DAY_LENGTH;
}

/** "0.3 days ahead of", "1.2 days behind" or "level with". */
export function describeDelta(days: number): string {
  if (Math.abs(days) < 0.05) return 'level with';
  const n = Math.abs(days);
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} day${n === 1 ? '' : 's'} ${days < 0 ? 'ahead of' : 'behind'}`;
}
