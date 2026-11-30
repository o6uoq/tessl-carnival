import { describe, expect, it } from 'vitest';
import { WEATHER, createWeather, flashLevel, stepWeather } from './weather';

describe('lightning', () => {
  it('never flashes twice within 3 seconds, even when it always could', () => {
    const weather = createWeather();
    const flashes: number[] = [];
    for (let t = 0; t < 60; t += 1 / 60) {
      stepWeather(weather, 1, 1 / 60, () => 0);
      if (weather.sinceFlash === 0) flashes.push(t);
    }
    expect(flashes.length).toBeGreaterThan(5);
    for (let i = 1; i < flashes.length; i++) {
      expect(flashes[i] - flashes[i - 1]).toBeGreaterThanOrEqual(WEATHER.minGap - 1e-9);
    }
  });

  it('fades each flash over at least 0.3 s', () => {
    const weather = createWeather();
    stepWeather(weather, 1, 1 / 60, () => 0);
    expect(flashLevel(weather)).toBe(1);
    stepWeather(weather, 1, 0.29, () => 1);
    expect(flashLevel(weather)).toBeGreaterThan(0);
    expect(WEATHER.fade).toBeGreaterThanOrEqual(0.3);
  });

  it('has no lightning before the storm builds', () => {
    const weather = createWeather();
    for (let t = 0; t < 30; t += 0.1) stepWeather(weather, 0.1, 0.1, () => 0);
    expect(flashLevel(weather)).toBe(0);
  });

  it('follows each flash with thunder', () => {
    const weather = createWeather();
    stepWeather(weather, 1, 0.01, () => 0);
    let thunder = false;
    for (let t = 0; t < 2.5 && !thunder; t += 0.01)
      thunder = stepWeather(weather, 1, 0.01, () => 1);
    expect(thunder).toBe(true);
  });
});
