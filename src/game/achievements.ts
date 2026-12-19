import { Emitter } from '../sim/events';
import { Tile } from '../sim/grid';
import { Game } from './game';

export interface Achievement {
  id: string;
  icon: string;
  name: string;
  hint: string;
  check: (g: Game) => boolean;
}

function countRoads(g: Game): number {
  let n = 0;
  for (const t of g.world.grid.tiles) if (t === Tile.Road) n++;
  return n;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'road', icon: '🛣️', name: 'Groundbreaking', hint: 'Build your first road', check: (g) => countRoads(g) > 0 },
  { id: 'signal', icon: '🚦', name: 'Stop and go', hint: 'Install traffic lights', check: (g) => g.world.signals.size > 0 },
  { id: 'roundabout', icon: '⭕', name: 'Round and round', hint: 'Build a roundabout', check: (g) => g.world.roundabouts.size > 0 },
  { id: 'bus', icon: '🚌', name: 'All aboard', hint: 'Start a bus line', check: (g) => g.transit.lines.length > 0 },
  { id: 'transfer', icon: '🔁', name: 'Change here', hint: 'A rider changes between bus lines', check: (g) => g.transit.stats.transfers > 0 },
  { id: 'taxi', icon: '🚕', name: 'Hail a cab', hint: 'Complete a taxi ride', check: (g) => g.hail.stats.taxiRides > 0 },
  { id: 'rideshare', icon: '📱', name: 'Five stars', hint: 'Complete 50 ride-hail trips', check: (g) => g.hail.stats.rideshareRides >= 50 },
  { id: 'avenue', icon: '🏙️', name: 'Boulevardier', hint: 'Build 20 tiles of avenue', check: (g) => g.world.avenues.size >= 20 },
  { id: 'greenwave', icon: '🌊', name: 'Surfing the green', hint: 'Set up a green wave', check: (g) => g.tutorialFlags.has('greenWave') },
  {
    id: 'adaptive',
    icon: '🧠',
    name: 'Smart city',
    hint: 'Run 5 adaptive signals',
    check: (g) => [...g.world.signals.values()].filter((s) => s.mode === 'adaptive').length >= 5,
  },
  { id: 'crowd', icon: '🎟️', name: 'Full house', hint: 'Get 90% of a 20+ crowd to an event', check: (g) => g.tutorialFlags.has('fullHouse') },
  {
    id: 'flow',
    icon: '🍃',
    name: 'Free flowing',
    hint: 'Hold 95% traffic flow with 500+ residents',
    check: (g) => g.trips.stats.flow >= 0.95 && g.world.buildings.totals().residents >= 500,
  },
  { id: 'lifesaver', icon: '🚑', name: 'Lifesaver', hint: 'Get 5 ambulances to their call on time', check: (g) => g.emergencies.stats.onTime >= 5 },
  { id: 'trips', icon: '🧳', name: 'Ten thousand trips', hint: 'Complete 10,000 trips', check: (g) => g.trips.stats.completed >= 10000 },
  { id: 'rich', icon: '💰', name: 'Deep pockets', hint: 'Save up $100,000', check: (g) => g.world.money >= 100000 },
  { id: 'mega', icon: '🌆', name: 'Megacity', hint: 'Grow into a megacity', check: (g) => g.progression.isFinal },
];

type AchievementEvents = { earned: Achievement };

/** Tracks which achievements the player has earned in this city. */
export class Achievements {
  readonly events = new Emitter<AchievementEvents>();
  readonly earned = new Set<string>();
  private timer = 0;

  constructor(private game: Game) {
    game.happenings.events.on('ended', (h) => {
      if (h.requested >= 20 && h.arrived >= h.requested * 0.9) game.tutorialFlags.add('fullHouse');
    });
  }

  /** Check every achievement; returns the ones newly earned. */
  check(): Achievement[] {
    const fresh: Achievement[] = [];
    for (const a of ACHIEVEMENTS) {
      if (this.earned.has(a.id) || !a.check(this.game)) continue;
      this.earned.add(a.id);
      fresh.push(a);
      this.events.emit('earned', a);
    }
    return fresh;
  }

  update(dt: number): void {
    if (this.game.progression.sandbox) return; // achievements are for the campaign
    this.timer += dt;
    if (this.timer < 1) return;
    this.timer = 0;
    this.check();
  }

  /**
   * Mark achievements from a save as earned without announcing them. Saves from
   * before achievements existed pass undefined: whatever the city already
   * qualifies for is granted quietly.
   */
  restore(ids: string[] | undefined): void {
    if (!ids) {
      for (const a of ACHIEVEMENTS) if (a.check(this.game)) this.earned.add(a.id);
      return;
    }
    for (const id of ids) if (ACHIEVEMENTS.some((a) => a.id === id)) this.earned.add(id);
  }
}
