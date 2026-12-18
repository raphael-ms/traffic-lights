import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { CLEAR_SPELL, RAIN_FADE, RAIN_SLOWDOWN, RAIN_SPELL, Weather } from '../src/sim/weather';
import { World } from '../src/sim/world';

describe('Weather', () => {
  it('alternates clear spells and showers, fading in and out', () => {
    const w = new Weather(3);
    let rained = false;
    let cleared = false;
    for (let t = 0; t < CLEAR_SPELL[1] + RAIN_SPELL[1] + 30; t += 0.5) {
      w.update(0.5);
      if (w.sky === 'rain') rained = true;
      if (rained && w.sky === 'clear') cleared = true;
      expect(w.intensity).toBeGreaterThanOrEqual(0);
      expect(w.intensity).toBeLessThanOrEqual(1);
    }
    expect(rained).toBe(true);
    expect(cleared).toBe(true);
  });

  it('slows traffic by up to RAIN_SLOWDOWN', () => {
    const w = new Weather();
    w.set('rain', 100);
    w.update(RAIN_FADE / 2);
    expect(w.speedFactor).toBeCloseTo(1 - RAIN_SLOWDOWN / 2, 6);
    w.update(RAIN_FADE);
    expect(w.speedFactor).toBeCloseTo(1 - RAIN_SLOWDOWN, 6);
  });

  it('stays dry while disabled', () => {
    const w = new Weather();
    w.enabled = () => false;
    for (let t = 0; t < 1000; t++) w.update(1);
    expect(w.intensity).toBe(0);
  });

  it('feeds the traffic sim and keeps the Village dry', () => {
    const game = new Game(new World(20, 20));
    for (let i = 0; i < 30 * 400; i += 30) game.update(1);
    expect(game.weather.intensity).toBe(0);
    game.progression.setStage(1);
    game.weather.set('rain', 100);
    for (let i = 0; i < 30 * (RAIN_FADE + 1); i++) game.update(1 / 30);
    expect(game.traffic.speedFactor).toBeCloseTo(1 - RAIN_SLOWDOWN, 6);
  });
});
