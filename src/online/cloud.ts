import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { Emitter } from '../sim/events';
import { compareRuns, RankedRun, RunSummary } from '../game/run';
import { isValidSave, SaveData } from '../game/save';

/** Which ranking to show. */
export type Board = 'all' | 'week' | 'population';

export const NAME_KEY = 'traffic-lights:player-name';
export const MAX_NAME = 24;

export interface Player {
  id: string;
  email: string | null;
  name: string;
}

export type CloudEvents = {
  /** Sign-in state changed (null when signed out). */
  player: Player | null;
};

/** Trim and clamp a display name; falls back to "Engineer". */
export function cleanName(raw: string | null | undefined): string {
  const n = (raw ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  return n || 'Engineer';
}

/** Supabase-backed leaderboard, auth and cloud saves. Every call is a no-op when not configured. */
export class Cloud {
  readonly events = new Emitter<CloudEvents>();
  /** Set once the library has loaded; supabase-js is only downloaded when online features are configured. */
  private client: SupabaseClient | null = null;
  readonly enabled: boolean;
  /** Resolves when the client is ready (or immediately when not configured). */
  readonly ready: Promise<void>;
  player: Player | null = null;

  constructor(
    url = import.meta.env.VITE_SUPABASE_URL || import.meta.env.NEXT_PUBLIC_SUPABASE_URL,
    key = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  ) {
    this.enabled = !!(url && key);
    this.ready = this.enabled ? this.connect(url!, key!) : Promise.resolve();
  }

  private async connect(url: string, key: string): Promise<void> {
    try {
      const { createClient } = await import('@supabase/supabase-js');
      this.client = createClient(url, key, { auth: { persistSession: true, detectSessionInUrl: true } });
      this.client.auth.onAuthStateChange((_e, session) => {
        // Defer: supabase-js forbids awaiting its own calls inside this callback.
        setTimeout(() => this.setSession(session), 0);
      });
    } catch {
      /* offline or blocked: online features stay unavailable */
    }
  }

  private setSession(session: Session | null): void {
    const u = session?.user;
    const next: Player | null = u
      ? { id: u.id, email: u.email ?? null, name: cleanName((u.user_metadata?.name as string) ?? localName()) }
      : null;
    if (next?.id === this.player?.id && next?.name === this.player?.name) return;
    this.player = next;
    this.events.emit('player', next);
  }

  /** Email a magic link; the player is signed in when they open it. */
  async sendMagicLink(email: string, name: string): Promise<string | null> {
    await this.ready;
    if (!this.client) return 'Online features are not configured.';
    const clean = cleanName(name);
    saveLocalName(clean);
    const { error } = await this.client.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: location.origin + location.pathname, data: { name: clean } },
    });
    return error ? error.message : null;
  }

  async signOut(): Promise<void> {
    await this.ready;
    await this.client?.auth.signOut();
  }

  async rename(name: string): Promise<string | null> {
    await this.ready;
    if (!this.client || !this.player) return 'Not signed in.';
    const clean = cleanName(name);
    saveLocalName(clean);
    const { error } = await this.client.auth.updateUser({ data: { name: clean } });
    if (error) return error.message;
    // Carry the new name onto the player's existing runs.
    await this.client.from('runs').update({ player_name: clean }).eq('user_id', this.player.id);
    this.player = { ...this.player, name: clean };
    this.events.emit('player', this.player);
    return null;
  }

  /** Create or advance the player's row for this run. */
  async submitRun(run: RunSummary): Promise<string | null> {
    await this.ready;
    if (!this.client || !this.player) return 'Not signed in.';
    const { error } = await this.client.from('runs').upsert(
      {
        id: run.id,
        user_id: this.player.id,
        player_name: this.player.name,
        stage: run.stage,
        sim_seconds: run.simSeconds,
        stage_times: run.stageTimes,
        population: run.population,
        flow: Math.max(0, Math.min(1, run.flow)),
      },
      { onConflict: 'id' },
    );
    return error ? error.message : null;
  }

  /**
   * Each player's best run, best first. 'week' ranks only runs played since
   * Monday; 'population' ranks every player's best run by city size.
   */
  async leaderboard(limit = 25, board: Board = 'all'): Promise<RankedRun[] | null> {
    await this.ready;
    if (!this.client) return null;
    if (board === 'week') {
      const { data, error } = await this.client
        .from('runs')
        .select('user_id, player_name, stage, sim_seconds, population')
        .gte('updated_at', weekStart().toISOString())
        .order('stage', { ascending: false })
        .order('sim_seconds', { ascending: true })
        .limit(500);
      return error ? null : bestPerPlayer(data as RankedRun[]).slice(0, limit);
    }
    let q = this.client.from('leaderboard').select('user_id, player_name, stage, sim_seconds, population');
    if (board === 'population') q = q.order('population', { ascending: false });
    const { data, error } = await q.limit(limit);
    return error ? null : (data as RankedRun[]);
  }

  /** The #1 run's name and stage times, to race against. */
  async leader(): Promise<{ name: string; userId: string; stageTimes: number[] } | null> {
    await this.ready;
    if (!this.client) return null;
    const { data, error } = await this.client
      .from('runs')
      .select('user_id, player_name, stage_times')
      .order('stage', { ascending: false })
      .order('sim_seconds', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return { name: data.player_name as string, userId: data.user_id as string, stageTimes: (data.stage_times as number[]) ?? [] };
  }

  /** The signed-in player's own runs, most recent first. */
  async myRuns(limit = 8): Promise<(RankedRun & { updated_at: string })[] | null> {
    await this.ready;
    if (!this.client || !this.player) return null;
    const { data, error } = await this.client
      .from('runs')
      .select('user_id, player_name, stage, sim_seconds, population, updated_at')
      .eq('user_id', this.player.id)
      .order('updated_at', { ascending: false })
      .limit(limit);
    return error ? null : (data as (RankedRun & { updated_at: string })[]);
  }

  /** How many players have a ranked run. */
  async playerCount(): Promise<number | null> {
    await this.ready;
    if (!this.client) return null;
    const { count, error } = await this.client.from('leaderboard').select('user_id', { count: 'exact', head: true });
    return error ? null : (count ?? 0);
  }

  /** The signed-in player's rank among best runs (1-based), or null. */
  async myRank(): Promise<{ rank: number; run: RankedRun } | null> {
    await this.ready;
    if (!this.client || !this.player) return null;
    const mine = await this.client
      .from('leaderboard')
      .select('user_id, player_name, stage, sim_seconds, population')
      .eq('user_id', this.player.id)
      .maybeSingle();
    const run = mine.data as RankedRun | null;
    if (!run) return null;
    // Players ahead: higher stage, or the same stage reached sooner.
    const { count } = await this.client
      .from('leaderboard')
      .select('user_id', { count: 'exact', head: true })
      .or(`stage.gt.${run.stage},and(stage.eq.${run.stage},sim_seconds.lt.${run.sim_seconds})`);
    return { rank: (count ?? 0) + 1, run };
  }

  async pushSave(data: SaveData): Promise<boolean> {
    await this.ready;
    if (!this.client || !this.player) return false;
    const { error } = await this.client
      .from('saves')
      .upsert({ user_id: this.player.id, data, saved_at: new Date(data.savedAt).toISOString() }, { onConflict: 'user_id' });
    return !error;
  }

  async pullSave(): Promise<SaveData | null> {
    await this.ready;
    if (!this.client || !this.player) return null;
    const { data, error } = await this.client.from('saves').select('data').eq('user_id', this.player.id).maybeSingle();
    if (error || !data) return null;
    return isValidSave(data.data) ? (data.data as SaveData) : null;
  }
}

export function localName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveLocalName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* ignore */
  }
}

/** Midnight UTC on the most recent Monday: weekly rankings reset then. */
export function weekStart(now = new Date()): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d;
}

/** Keep each player's best run, in ranking order. */
export function bestPerPlayer(rows: RankedRun[]): RankedRun[] {
  const best = new Map<string, RankedRun>();
  for (const r of rows) {
    const key = r.user_id ?? r.player_name;
    const had = best.get(key);
    if (!had || compareRuns(r, had) < 0) best.set(key, r);
  }
  return [...best.values()].sort(compareRuns);
}
