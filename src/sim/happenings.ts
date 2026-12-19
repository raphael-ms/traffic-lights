import { Building, capacityOf, isStadium } from './buildings';
import { Emitter } from './events';
import { Trip, TripManager } from './trips';
import { World } from './world';

export type HappeningKind = 'concert' | 'match' | 'sale';

export interface Happening {
  kind: HappeningKind;
  title: string;
  venue: number;
  x: number;
  z: number;
  /** Sim time the crowd stops coming. */
  endsAt: number;
  /** Sim time the result is reported (late arrivals still count until then). */
  reportAt: number;
  requested: number;
  arrived: number;
}

/** Seconds of extra trips toward the venue. */
export const HAPPENING_DURATION = 45;
/** Seconds after the crowd stops in which late arrivals still count. */
export const HAPPENING_WRAP_UP = 30;
/** Seconds between events: a random value in this range. */
export const HAPPENING_GAP: [number, number] = [160, 280];
/** Money paid for each visitor who arrives. */
export const VISITOR_BONUS = 4;

const LABELS: Record<HappeningKind, { icon: string; name: string }> = {
  concert: { icon: '🎵', name: 'Concert' },
  match: { icon: '🏟️', name: 'Big game' },
  sale: { icon: '🛍️', name: 'Grand sale' },
};

export type HappeningEvents = {
  started: Happening;
  ended: Happening;
};

/**
 * Occasional crowd events: for a while, many residents head to one venue at
 * once, testing the roads around it. Visitors who arrive earn a bonus.
 */
export class Happenings {
  readonly events = new Emitter<HappeningEvents>();
  current: Happening | null = null;
  /** Sim time the next event may start. */
  nextAt: number;
  enabled: () => boolean = () => true;
  private acc = 0;

  constructor(
    private world: World,
    private trips: TripManager,
  ) {
    this.nextAt = this.gap();
    trips.onEventArrival = (trip) => {
      if (this.current && trip.event === this.current.venue) this.current.arrived++;
    };
  }

  private gap(): number {
    const [lo, hi] = HAPPENING_GAP;
    return lo + this.world.rng.next() * (hi - lo);
  }

  /** Crowd trips per second for the current city size. */
  rate(): number {
    const residents = this.world.buildings.totals().residents;
    return Math.min(3, 0.5 + residents / 800);
  }

  /** Start an event now. Returns null when there is no reachable venue. */
  start(now: number): Happening | null {
    const venue = this.pickVenue();
    if (!venue) return null;
    const kind: HappeningKind =
      venue.kind === 'shop' ? 'sale' : isStadium(venue) && this.world.rng.chance(0.6) ? 'match' : 'concert';
    const label = LABELS[kind];
    this.current = {
      kind,
      title: `${label.icon} ${label.name}`,
      venue: venue.id,
      x: venue.x,
      z: venue.z,
      endsAt: now + HAPPENING_DURATION,
      reportAt: now + HAPPENING_DURATION + HAPPENING_WRAP_UP,
      requested: 0,
      arrived: 0,
    };
    this.acc = 0;
    this.world.events.emit('message', { text: `${this.current.title} today! Crowds are heading across town.`, kind: 'info' });
    this.events.emit('started', this.current);
    return this.current;
  }

  update(dt: number, now: number): void {
    const h = this.current;
    if (!h) {
      if (now >= this.nextAt) {
        this.nextAt = now + this.gap();
        if (this.enabled()) this.start(now);
      }
      return;
    }
    const venue = this.world.buildings.list.find((b) => b.id === h.venue);
    if (now < h.endsAt && venue) {
      this.acc += this.rate() * dt;
      while (this.acc >= 1) {
        this.acc--;
        const home = this.pickHome(venue);
        if (!home) break;
        const trip: Trip = { from: home.id, to: venue.id, purpose: 'shop', event: venue.id };
        if (this.trips.request(trip)) h.requested++;
      }
    }
    if (now >= h.reportAt || !venue) this.finish();
  }

  private finish(): void {
    const h = this.current!;
    this.current = null;
    const bonus = h.arrived * VISITOR_BONUS;
    if (bonus > 0) this.world.earn(bonus);
    const share = h.requested > 0 ? h.arrived / h.requested : 0;
    const text =
      h.requested === 0
        ? `${h.title} was called off: nobody could get there.`
        : `${h.title} is over: ${h.arrived} of ${h.requested} visitors made it (+$${bonus}).`;
    this.world.events.emit('message', { text, kind: share >= 0.6 ? 'good' : 'warn' });
    this.events.emit('ended', h);
  }

  private pickVenue(): Building | null {
    const store = this.world.buildings;
    const options = store.list.filter((b) => b.kind !== 'home' && b.facing !== -1);
    if (options.length === 0) return null;
    // Stadiums host most events when the city has one.
    const stadiums = options.filter(isStadium);
    if (stadiums.length > 0 && this.world.rng.chance(0.7)) return stadiums[this.world.rng.int(stadiums.length)];
    let total = 0;
    for (const b of options) total += capacityOf(b);
    let r = this.world.rng.next() * total;
    for (const b of options) {
      r -= capacityOf(b);
      if (r <= 0) return b;
    }
    return options[options.length - 1];
  }

  private pickHome(venue: Building): Building | null {
    const homes = this.world.buildings.list.filter((b) => b.kind === 'home' && b.facing !== -1);
    for (let tries = 0; tries < 6 && homes.length > 0; tries++) {
      const h = homes[this.world.rng.int(homes.length)];
      if (this.trips.connected(h, venue)) return h;
    }
    return null;
  }
}
