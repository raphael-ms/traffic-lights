import { DAY_LENGTH } from '../sim/clock';
import { STAGES } from './progression';
import { SaveData } from './save';

export interface SaveSummary {
  /** "🏙️ City" or "🧪 Sandbox". */
  mode: string;
  /** "Day 12 · 340 buildings". */
  detail: string;
  /** "Saved 5 minutes ago". */
  when: string;
}

/** "just now", "5 minutes ago", "3 hours ago", "2 days ago", or a date past a week. */
export function timeAgo(then: number, now = Date.now()): string {
  const s = Math.max(0, (now - then) / 1000);
  if (s < 60) return 'just now';
  const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  if (s < 3600) return plural(Math.floor(s / 60), 'minute');
  if (s < 86400) return plural(Math.floor(s / 3600), 'hour');
  if (s < 7 * 86400) return plural(Math.floor(s / 86400), 'day');
  return new Date(then).toLocaleDateString();
}

/** What a save slot shows, read straight from the save without loading it. */
export function summarizeSave(d: SaveData, now = Date.now()): SaveSummary {
  const stage = STAGES[Math.min(Math.max(0, d.stage), STAGES.length - 1)];
  const mode = d.sandbox ? '🧪 Sandbox' : `${stage.icon} ${stage.name}`;
  const day = Math.floor((d.clock ?? 0) / DAY_LENGTH) + 1;
  const n = d.buildings.length;
  return {
    mode,
    detail: `Day ${day} · ${n.toLocaleString()} building${n === 1 ? '' : 's'} · $${Math.round(d.money).toLocaleString()}`,
    when: `Saved ${timeAgo(d.savedAt, now)}`,
  };
}
