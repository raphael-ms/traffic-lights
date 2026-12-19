import { Emitter } from '../sim/events';
import { RankedRun } from '../game/run';
import { Cloud, Player } from './cloud';

export interface StandingState {
  player: Player | null;
  /** 1-based place of the player's best run, or null when unranked. */
  rank: number | null;
  /** The player's best run on the board. */
  best: RankedRun | null;
  /** Players with a ranked run. */
  players: number | null;
}

/**
 * Where the signed-in player stands on the global ranking, kept fresh for
 * the HUD so the ranking is always in view, not only inside a dialog.
 */
export class Standing {
  readonly events = new Emitter<{ changed: StandingState }>();
  state: StandingState = { player: null, rank: null, best: null, players: null };
  private ticket = 0;

  constructor(private cloud: Cloud) {
    cloud.events.on('player', (p) => {
      this.state = { ...this.state, player: p, rank: p ? this.state.rank : null, best: p ? this.state.best : null };
      this.events.emit('changed', this.state);
      void this.refresh();
    });
  }

  /** Ask the server again; call after a run is submitted. */
  async refresh(): Promise<StandingState> {
    if (!this.cloud.enabled) return this.state;
    const ticket = ++this.ticket;
    const [mine, players] = await Promise.all([
      this.cloud.myRank().catch(() => null),
      this.cloud.playerCount().catch(() => null),
    ]);
    if (ticket !== this.ticket) return this.state;
    this.state = {
      player: this.cloud.player,
      rank: mine?.rank ?? null,
      best: mine?.run ?? null,
      players: players ?? this.state.players,
    };
    this.events.emit('changed', this.state);
    return this.state;
  }
}

const LAST_RANK_KEY = 'traffic-lights:last-rank';

/** The rank this device last showed the player, to notice being overtaken. */
export const lastRank = {
  load(userId: string): number | null {
    try {
      const raw = JSON.parse(localStorage.getItem(LAST_RANK_KEY) ?? 'null') as { id: string; rank: number } | null;
      return raw && raw.id === userId ? raw.rank : null;
    } catch {
      return null;
    }
  },
  save(userId: string, rank: number): void {
    try {
      localStorage.setItem(LAST_RANK_KEY, JSON.stringify({ id: userId, rank }));
    } catch {
      /* ignore */
    }
  },
};

/** "#3 of 41", or "#3" when the field size is unknown. */
export function rankLabel(rank: number, players: number | null): string {
  return players && players >= rank ? `#${rank} of ${players}` : `#${rank}`;
}

/** Initials for an avatar badge: "Ada Lovelace" → "AL". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = [...parts[0]][0] ?? '';
  const last = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? '') : '';
  return (first + last).toUpperCase();
}
