import { COSTS, StopKind, World } from '../sim/world';
import { Tile } from '../sim/grid';
import { lPath, TileXZ } from './paths';

export type ToolId = 'select' | 'road' | 'avenue' | 'oneway' | 'signal' | 'roundabout' | StopKind | 'bulldoze';

const STOP_TOOLS: readonly ToolId[] = ['bus', 'taxi', 'rideshare'];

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
    if (this.tool === 'roundabout') {
      const t = this.dragEnd ?? hover!;
      const valid = (p: TileXZ) => this.world.canPlaceRoundabout(p.x, p.z);
      return { tiles: [t], valid, label: valid(t) ? `$${COSTS.roundabout}` : '' };
    }
    if (STOP_TOOLS.includes(this.tool)) {
      const kind = this.tool as StopKind;
      const t = this.dragEnd ?? hover!;
      const valid = (p: TileXZ) => this.world.canPlaceStop(p.x, p.z);
      return { tiles: [t], valid, label: valid(t) ? `$${COSTS[kind]}` : '' };
    }
    const tiles = lPath(a, b);
    if (this.tool === 'avenue') {
      const valid = (t: TileXZ) =>
        this.world.grid.isRoad(t.x, t.z) || this.world.canBuildRoad(t.x, t.z);
      const { cost } = this.world.avenuePlan(tiles);
      return { tiles, valid, label: cost > 0 ? `$${cost}` : '' };
    }
    if (this.tool === 'oneway') {
      const valid = (t: TileXZ) => this.world.canOneWay(t.x, t.z);
      const fresh = tiles.filter((t) => valid(t) && !this.world.grid.oneWay.has(this.world.grid.idx(t.x, t.z))).length;
      const label = tiles.length === 1 ? (valid(tiles[0]) ? 'Click to cycle direction' : '') : fresh > 0 ? `$${fresh * COSTS.oneway}` : '';
      return { tiles, valid, label };
    }
    if (this.tool === 'road') {
      const valid = (t: TileXZ) => this.world.canBuildRoad(t.x, t.z) || this.world.grid.isRoad(t.x, t.z);
      const newTiles = tiles.filter((t) => this.world.canBuildRoad(t.x, t.z)).length;
      const cost = newTiles * COSTS.road;
      return { tiles, valid, label: cost > 0 ? `$${cost}` : '' };
    }
    const valid = (t: TileXZ) => this.world.grid.get(t.x, t.z) === Tile.Road;
    if (tiles.length === 1) {
      const idx = this.world.grid.idx(tiles[0].x, tiles[0].z);
      if (this.world.signals.has(idx)) return { tiles, valid, label: 'Remove lights' };
      if (this.world.stops.has(idx)) return { tiles, valid, label: 'Remove stop' };
      if (this.world.roundabouts.has(idx)) return { tiles, valid, label: 'Remove roundabout' };
    }
    const n = tiles.filter(valid).length;
    return { tiles, valid, label: n > 0 ? `Remove ${n}` : '' };
  }

  commit(): void {
    if (!this.dragStart || !this.dragEnd) return;
    const tiles = lPath(this.dragStart, this.dragEnd);
    if (this.tool === 'road') this.world.buildRoads(tiles);
    else if (this.tool === 'avenue') this.world.buildAvenues(tiles);
    else if (this.tool === 'oneway') this.world.applyOneWay(tiles);
    else if (this.tool === 'signal') this.world.placeSignal(this.dragEnd.x, this.dragEnd.z);
    else if (this.tool === 'roundabout') this.world.placeRoundabout(this.dragEnd.x, this.dragEnd.z);
    else if (STOP_TOOLS.includes(this.tool)) this.world.placeStop(this.dragEnd.x, this.dragEnd.z, this.tool as StopKind);
    else if (this.tool === 'bulldoze') {
      // A single click on a signalized junction removes just the lights.
      const t = tiles[0];
      const removedOne = tiles.length === 1 && (this.world.removeSignal(t.x, t.z) || this.world.removeStop(t.x, t.z) || this.world.removeRoundabout(t.x, t.z));
      if (!removedOne) this.world.removeRoads(tiles);
    }
    this.cancel();
  }

  cancel(): void {
    this.dragStart = null;
    this.dragEnd = null;
  }
}
