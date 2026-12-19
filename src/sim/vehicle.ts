import { Dir } from './grid';
import { LaneCurve, LanePos } from './lanes';

export type VehicleKind = 'car' | 'bus' | 'taxi' | 'rideshare' | 'ambulance';

export interface Vehicle {
  id: number;
  kind: VehicleKind;
  /** Tile indices to drive through. */
  path: number[];
  /** Index into path of the tile the vehicle is on. */
  k: number;
  /** Arc distance along the current tile's lane curve. */
  s: number;
  v: number;
  inDir: Dir;
  outDir: Dir;
  curve: LaneCurve;
  /** Lane at the entry edge of the current tile. */
  inLane: LanePos;
  /** Lane at the exit edge of the current tile. */
  outLane: LanePos;
  length: number;
  maxSpeed: number;
  color: number;
  /** Junction tile this vehicle holds a reservation on, or -1. */
  committed: number;
  /** Sim time when the vehicle started waiting at a junction, or -1. */
  waitStart: number;
  /** Sim time the vehicle entered the tile it is on (for junction delay). */
  tileEnteredAt: number;
  /** Seconds spent (nearly) stopped in a row. */
  stuckTime: number;
  /** Seconds left standing still at a stop (bus stop, pickup). */
  dwell: number;
  /** Where to stop on this path: path index and duration. */
  stops: { k: number; duration: number }[];
  /** Arc distance into the final tile where the trip ends. */
  endS: number;
  startTime: number;
  idealTime: number;
  /** Opaque payload owned by whoever spawned the vehicle. */
  trip: unknown;
  // Render state (world space).
  x: number;
  z: number;
  heading: number;
}

export const VEHICLE_SPECS: Record<VehicleKind, { length: number; maxSpeed: number }> = {
  car: { length: 0.3, maxSpeed: 1.8 },
  taxi: { length: 0.3, maxSpeed: 1.8 },
  rideshare: { length: 0.3, maxSpeed: 1.8 },
  bus: { length: 0.62, maxSpeed: 1.4 },
  ambulance: { length: 0.36, maxSpeed: 2.3 },
};
