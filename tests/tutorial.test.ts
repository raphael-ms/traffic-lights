import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { STEPS, Tutorial } from '../src/game/tutorial';
import { seedVillage } from '../src/sim/scenario';
import { World } from '../src/sim/world';

describe('Tutorial', () => {
  it('starts at connecting the village and advances when it is connected', () => {
    const world = new World(64, 16, 5000);
    const game = new Game(world);
    seedVillage(world);
    const t = new Tutorial(game);
    expect(t.current?.id).toBe('connect');
    expect(t.update()).toBe(false);
    // Connect every building with a road loop along row z = 33 / column x = 36.
    const tiles = [];
    for (let x = 26; x <= 38; x++) tiles.push({ x, z: 33 });
    for (let z = 26; z <= 33; z++) tiles.push({ x: 26, z });
    world.buildRoads(tiles);
    for (const b of world.buildings.list) {
      if (b.facing === -1) world.buildRoads([{ x: b.x, z: b.z + 1 }, { x: b.x, z: b.z - 1 }]);
    }
    expect(world.buildings.totals().disconnected).toBe(0);
    expect(t.update()).toBe(true);
    expect(t.current?.id).toBe(STEPS[1].id);
  });

  it('can be dismissed', () => {
    const t = new Tutorial(new Game(new World(32, 16)));
    t.dismiss();
    expect(t.current).toBeNull();
  });
});
