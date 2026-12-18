import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { STAGES } from '../src/game/progression';
import { restore, serialize } from '../src/game/save';
import { World } from '../src/sim/world';

describe('sandbox mode', () => {
  it('opens the whole map with every tool and a big budget', () => {
    const world = new World(64, 16);
    const game = new Game(world);
    game.progression.startSandbox();
    expect(game.progression.sandbox).toBe(true);
    expect(game.progression.isFinal).toBe(true);
    for (const s of STAGES) for (const u of s.unlocks) expect(game.progression.unlocked.has(u)).toBe(true);
    expect(world.money).toBe(1_000_000);
    const u = world.grid.unlocked;
    expect(u.maxX - u.minX).toBe(64);
  });

  it('awards no achievements', () => {
    const game = new Game(new World(20, 20));
    game.progression.startSandbox();
    game.world.buildRoads([{ x: 3, z: 3 }]);
    for (let i = 0; i < 60; i++) game.update(1 / 30);
    expect(game.achievements.earned.size).toBe(0);
  });

  it('is remembered by saves', () => {
    const game = new Game(new World(20, 20));
    game.progression.startSandbox();
    const data = serialize(game);
    expect(data.sandbox).toBe(true);
    const again = new Game(new World(20, 20));
    restore(again, data);
    expect(again.progression.sandbox).toBe(true);
    const campaign = serialize(new Game(new World(20, 20)));
    expect(campaign.sandbox).toBeUndefined();
  });
});
