import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { compareRuns, describeDelta, formatDays, isRankable, RankedRun, RunTracker, splitDelta } from '../src/game/run';
import { DAY_LENGTH } from '../src/sim/clock';
import { isValidSave, restore, serialize } from '../src/game/save';
import { World } from '../src/sim/world';

describe('run tracking', () => {
  it('records when each stage is reached during play', () => {
    const game = new Game(new World(64, 16));
    game.clock.elapsed = 500;
    game.progression.advance();
    game.clock.elapsed = 1300;
    game.progression.advance();
    expect(game.run.stageTimes).toEqual([0, 500, 1300]);
    const s = game.run.summary(321.4, 0.66666);
    expect(s).toMatchObject({ stage: 2, simSeconds: 1300, population: 321, flow: 0.667 });
    expect(isRankable(s)).toBe(true);
  });

  it('keeps the first time a stage was reached', () => {
    const r = new RunTracker();
    r.reach(1, 100);
    r.reach(1, 50);
    expect(r.stageTimes).toEqual([0, 100]);
  });

  it('does not track sandbox games', () => {
    const game = new Game(new World(64, 16));
    game.progression.startSandbox();
    expect(game.run.stage).toBe(0);
  });

  it('village runs are not ranked', () => {
    expect(isRankable(new RunTracker().summary(10, 1))).toBe(false);
  });

  it('round-trips through saves and upgrades old saves', () => {
    const a = new Game(new World(64, 16));
    a.clock.elapsed = 420;
    a.progression.advance();
    const data = JSON.parse(JSON.stringify(serialize(a)));
    expect(isValidSave(data)).toBe(true);
    const b = new Game(new World(64, 16));
    restore(b, data);
    expect(b.run.id).toBe(a.run.id);
    expect(b.run.stageTimes).toEqual([0, 420]);

    delete data.runId;
    delete data.stageTimes;
    const c = new Game(new World(64, 16));
    restore(c, data);
    expect(c.run.id).not.toBe(a.run.id);
    expect(c.run.stageTimes).toEqual([0, 420]);
  });
});

describe('ranking', () => {
  const run = (player_name: string, stage: number, sim_seconds: number, population = 0): RankedRun => ({
    player_name,
    stage,
    sim_seconds,
    population,
  });

  it('orders by stage, then speed, then population', () => {
    const rows = [run('slow', 2, 900), run('town', 1, 100), run('fast', 2, 600), run('big', 2, 600, 50)];
    expect(rows.sort(compareRuns).map((r) => r.player_name)).toEqual(['big', 'fast', 'slow', 'town']);
  });

  it('formats days', () => {
    expect(formatDays(360)).toBe('1.5 days');
    expect(formatDays(240 * 12)).toBe('12 days');
  });
});

describe('splits against the leader', () => {
  it('compares stage times in days', () => {
    const mine = [0, DAY_LENGTH, DAY_LENGTH * 3];
    const leader = [0, DAY_LENGTH * 1.5, DAY_LENGTH * 2, DAY_LENGTH * 4];
    expect(splitDelta(mine, leader, 1)).toBeCloseTo(-0.5);
    expect(splitDelta(mine, leader, 2)).toBeCloseTo(1);
    expect(splitDelta(mine, leader, 3)).toBeNull();
    expect(splitDelta(mine, leader, 0)).toBeNull();
  });

  it('describes the gap', () => {
    expect(describeDelta(-0.32)).toBe('0.3 days ahead of');
    expect(describeDelta(1.25)).toBe('1.3 days behind');
    expect(describeDelta(0.01)).toBe('level with');
  });
});
