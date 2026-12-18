import { Game } from './game';

export interface TutorialStep {
  id: string;
  title: string;
  text: string;
  done: (g: Game) => boolean;
}

function hasJunction(g: Game): boolean {
  const grid = g.world.grid;
  for (let i = 0; i < grid.tiles.length; i++) {
    if (grid.tiles[i] === 1 && grid.roadNeighborCount(grid.xOf(i), grid.zOf(i)) >= 3) return true;
  }
  return false;
}

export const STEPS: TutorialStep[] = [
  {
    id: 'connect',
    title: 'Connect the village',
    text: 'Pick 🛣️ Road (2) and drag from the houses to the farm buildings. Red markers show buildings with no road.',
    done: (g) => g.world.buildings.list.length > 0 && g.world.buildings.totals().disconnected === 0,
  },
  {
    id: 'commute',
    title: 'Watch them commute',
    text: 'Residents drive to work and back. Each finished trip pays a fare. Right-drag to pan, scroll to zoom, middle-drag to rotate.',
    done: (g) => g.trips.stats.completed >= 3,
  },
  {
    id: 'grow',
    title: 'Grow along your roads',
    text: 'New homes, shops and offices appear next to roads. Extend the network so the village has room to grow.',
    done: (g) => g.world.buildings.totals().residents >= 30,
  },
  {
    id: 'junction',
    title: 'Make a junction',
    text: 'Where three or four roads meet, drivers take turns. Build a crossing street to make one.',
    done: hasJunction,
  },
  {
    id: 'inspect',
    title: 'Inspect it',
    text: 'Use 🔍 Inspect (1) and click the junction to see how many cars are waiting. Press T for the traffic heatmap.',
    done: (g) => g.tutorialFlags.has('inspectedJunction'),
  },
  {
    id: 'signal',
    title: 'Add traffic lights',
    text: 'Busy junctions jam. Choose 🚦 Lights (3) and click a junction, then tune the green times in the inspector.',
    done: (g) => g.world.signals.size > 0,
  },
  {
    id: 'goal',
    title: 'Grow into a Town',
    text: 'Keep the traffic flowing and reach the population goal on the left. Bus stops unlock in the Town.',
    done: (g) => g.progression.stageIndex >= 1,
  },
];

const KEY = 'traffic-lights-tutorial';

/** Tracks which tutorial steps are done; persists progress across reloads. */
export class Tutorial {
  index = 0;
  dismissed = false;

  constructor(private game: Game) {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const d = JSON.parse(raw);
        this.index = Math.min(STEPS.length, Number(d.index) || 0);
        this.dismissed = !!d.dismissed;
      }
    } catch {
      /* storage unavailable */
    }
  }

  get current(): TutorialStep | null {
    return this.dismissed ? null : (STEPS[this.index] ?? null);
  }

  /** Advance past completed steps. Returns true if a step was completed. */
  update(): boolean {
    let advanced = false;
    while (!this.dismissed && this.index < STEPS.length && STEPS[this.index].done(this.game)) {
      this.index++;
      advanced = true;
    }
    if (advanced) this.persist();
    return advanced;
  }

  dismiss(): void {
    this.dismissed = true;
    this.persist();
  }

  reset(): void {
    this.index = 0;
    this.dismissed = false;
    this.persist();
  }

  private persist(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify({ index: this.index, dismissed: this.dismissed }));
    } catch {
      /* ignore */
    }
  }
}
