import { SaveData } from '../game/save';

export const SYNC_KEY = 'traffic-lights:cloud-synced';

/** The cloud save this device last wrote or loaded. */
export interface SyncMarker {
  runId?: string;
  savedAt: number;
}

export type SyncDecision =
  /** Cloud has nothing this device doesn't know: upload the local city. */
  | 'push'
  /** The same run went further on another device: offer to continue it here. */
  | 'offer-cloud'
  /** A different city is in the cloud: let the player pick one. */
  | 'choose';

export function markerOf(d: SaveData): SyncMarker {
  return { runId: d.runId, savedAt: d.savedAt };
}

/** What to do with the cloud save when a player signs in on this device. */
export function decideSync(local: SaveData, cloud: SaveData | null, marker: SyncMarker | null): SyncDecision {
  if (!cloud) return 'push';
  // This device wrote or loaded that exact save, so the local city is newer.
  if (marker && marker.runId === cloud.runId && marker.savedAt === cloud.savedAt) return 'push';
  if (cloud.runId && cloud.runId === local.runId) return (cloud.clock ?? 0) > (local.clock ?? 0) + 1 ? 'offer-cloud' : 'push';
  return 'choose';
}

export const syncMarker = {
  load(): SyncMarker | null {
    try {
      const raw = localStorage.getItem(SYNC_KEY);
      return raw ? (JSON.parse(raw) as SyncMarker) : null;
    } catch {
      return null;
    }
  },
  save(m: SyncMarker): void {
    try {
      localStorage.setItem(SYNC_KEY, JSON.stringify(m));
    } catch {
      /* ignore */
    }
  },
};
