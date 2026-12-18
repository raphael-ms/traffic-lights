import { describe, expect, it } from 'vitest';
import { ACHIEVEMENTS } from '../src/game/achievements';
import { Game } from '../src/game/game';
import { restore, serialize } from '../src/game/save';
import { World } from '../src/sim/world';

function setup() {
  const world = new World(20, 20, 5000, 7);
  const game = new Game(world);
  game.progression.growthInterval = () => Infinity;
  return { world, game };
}

describe('Achievements', () => {
  it('has unique ids', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });

  it('awards each achievement once, when earned', () => {
    const { world, game } = setup();
    const got: string[] = [];
    game.achievements.events.on('earned', (a) => got.push(a.id));
    expect(game.achievements.check()).toEqual([]);
    world.buildRoads([{ x: 5, z: 5 }, { x: 6, z: 5 }]);
    game.achievements.check();
    game.achievements.check();
    expect(got).toEqual(['road']);
    world.money = 200000;
    for (let i = 0; i < 40; i++) game.update(1 / 30);
    expect(got).toEqual(['road', 'rich']);
  });

  it('credits a well-attended crowd event', () => {
    const { game } = setup();
    game.happenings.events.emit('ended', {
      kind: 'concert', title: '', venue: 1, x: 0, z: 0, endsAt: 0, reportAt: 0, requested: 30, arrived: 28,
    });
    expect(game.achievements.check().map((a) => a.id)).toContain('crowd');
  });

  it('survives a save and quietly grants old saves what they qualify for', () => {
    const { world, game } = setup();
    world.buildRoads([{ x: 5, z: 5 }, { x: 6, z: 5 }]);
    game.achievements.check();
    const data = serialize(game);
    expect(data.achievements).toEqual(['road']);

    const b = setup();
    const announced: string[] = [];
    b.game.achievements.events.on('earned', (a) => announced.push(a.id));
    restore(b.game, data);
    b.game.achievements.check();
    expect([...b.game.achievements.earned]).toEqual(['road']);

    const c = setup();
    c.game.achievements.events.on('earned', (a) => announced.push(a.id));
    restore(c.game, { ...data, achievements: undefined });
    expect(c.game.achievements.earned.has('road')).toBe(true);
    c.game.achievements.check();
    expect(announced).toEqual([]);
  });
});
