import { COSTS, World } from '../sim/world';
import { Tile } from '../sim/grid';
import { lPath, TileXZ } from './paths';

export type ToolId = 'select' | 'road' | 'signal' | 'bulldoze';

export interface ToolPreview {
  tiles: TileXZ[];
  valid: (t: TileXZ) => boolean;
  label: string;
}

/** Drag-based build tools. Pure game logic; input and rendering live elsewhere. */
export class ToolController {
  tool: ToolId = 'road';
  private dragStart: TileXZ | null = null;
  private dragEnd: TileXZ | null = null;

  constructor(private world: World) {}

  setTool(t: ToolId): void {
    this.tool = t;
    this.cancel();
  }

  begin(t: TileXZ): void {
    if (this.tool === 'select') return;
    this.dragStart = t;
    this.dragEnd = t;
  }

  move(t: TileXZ): void {
    if (this.dragStart) this.dragEnd = t;
  }

  get dragging(): boolean {
    return this.dragStart !== null;
  }

  preview(hover: TileXZ | null): ToolPreview | null {
    const a = this.dragStart ?? hover;
    const b = this.dragEnd ?? hover;
    if (!a || !b || this.tool === 'select') return null;
    if (this.tool === 'signal') {
      const t = this.dragEnd ?? hover!;
      const valid = (p: TileXZ) => this.world.canPlaceSignal(p.x, p.z);
      return { tiles: [t], valid, label: valid(t) ? `$${COSTS.signal}` : '' };
    }
    const tiles = lPath(a, b);
    if (this.tool === 'road') {
      const valid = (t: TileXZ) => this.world.canBuildRoad(t.x, t.z) || this.world.grid.isRoad(t.x, t.z);
      const newTiles = tiles.filter((t) => this.world.canBuildRoad(t.x, t.z)).length;
      const cost = newTiles * COSTS.road;
      return { tiles, valid, label: cost > 0 ? `$${cost}` : '' };
    }
    const valid = (t: TileXZ) => this.world.grid.get(t.x, t.z) === Tile.Road;
    if (tiles.length === 1 && this.world.signals.has(this.world.grid.idx(tiles[0].x, tiles[0].z))) {
      return { tiles, valid, label: 'Remove lights' };
    }
    const n = tiles.filter(valid).length;
    return { tiles, valid, label: n > 0 ? `Remove ${n}` : '' };
  }

  commit(): void {
    if (!this.dragStart || !this.dragEnd) return;
    const tiles = lPath(this.dragStart, this.dragEnd);
    if (this.tool === 'road') this.world.buildRoads(tiles);
    else if (this.tool === 'signal') this.world.placeSignal(this.dragEnd.x, this.dragEnd.z);
    else if (this.tool === 'bulldoze') {
      // A single click on a signalized junction removes just the lights.
      const t = tiles[0];
      const removedLights = tiles.length === 1 && this.world.removeSignal(t.x, t.z);
      if (!removedLights) this.world.removeRoads(tiles);
    }
    this.cancel();
  }

  cancel(): void {
    this.dragStart = null;
    this.dragEnd = null;
  }
}
