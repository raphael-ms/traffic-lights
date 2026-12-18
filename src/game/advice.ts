import { Unlock } from './progression';
import { World } from '../sim/world';

/** What sits at a jam's bottleneck tile (with its article), and a suggestion that fits it. */
export interface JamAdvice {
  place: string;
  tip: string;
}

/**
 * Suggest a fix for a jam whose queue heads into `tile`, using only tools the
 * player has unlocked.
 */
export function adviseJam(world: World, tile: number, unlocked: ReadonlySet<Unlock>): JamAdvice {
  const g = world.grid;
  const x = g.xOf(tile);
  const z = g.zOf(tile);
  const avenue = unlocked.has('avenue');
  const widen = avenue ? 'upgrade the busiest approach to an avenue' : 'build a parallel road to share the load';
  if (world.isJunction(x, z)) {
    const sig = world.signals.get(tile);
    if (sig) {
      if (sig.mode === 'fixed') {
        return {
          place: 'a signalized junction',
          tip: unlocked.has('adaptive')
            ? 'switch the lights to adaptive, or give the busier road more green'
            : 'give the busier road more green in the inspector',
        };
      }
      return { place: 'adaptive lights', tip: `the junction is at capacity, so ${widen}` };
    }
    if (world.roundabouts.has(tile)) {
      return { place: 'a roundabout', tip: `swap it for traffic lights, or ${widen}` };
    }
    return {
      place: 'a junction',
      tip: unlocked.has('roundabout') ? 'add traffic lights or a roundabout' : 'add traffic lights',
    };
  }
  if (world.stops.has(tile)) {
    return { place: 'a stop', tip: 'vehicles stopping here block the lane, so move the stop to a quieter street' };
  }
  if (g.oneWay.has(tile)) return { place: 'a one-way street', tip: 'open another route in this direction' };
  if (world.avenues.has(tile)) return { place: 'an avenue', tip: 'add a parallel route so drivers can spread out' };
  return { place: 'a road', tip: widen };
}
