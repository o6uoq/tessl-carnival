import { describe, expect, it } from 'vitest';
import {
  SCORING,
  createScore,
  scoreBreakdown,
  scoreStep,
  stationBonus,
  type ScoreSample,
} from './scoring';

const level: ScoreSample = {
  distance: 0,
  braking: false,
  onLift: false,
  verticalG: 1,
  lateralG: 0,
};

/** Rides `seconds` with the multiplier held at x1 by braking first. */
function ride(sample: Partial<ScoreSample>, seconds = 1) {
  const score = createScore();
  for (let t = 0; t < seconds - 1e-9; t += 0.01) {
    scoreStep(score, { ...level, ...sample, braking: true }, 0.01);
  }
  return score;
}

describe('scoring', () => {
  it('gives 1 point per metre', () => {
    expect(ride({ distance: 0.5 }, 1).distance).toBeCloseTo(50);
  });

  it('gives 60 per second of airtime off the lift', () => {
    expect(ride({ verticalG: 0.1 }).airtime).toBeCloseTo(60);
    expect(ride({ verticalG: -0.25 }).airtime).toBeCloseTo(60);
    expect(ride({ verticalG: 0.3 }).airtime).toBe(0);
    expect(ride({ verticalG: 0.1, onLift: true }).airtime).toBe(0);
  });

  it('gives 40 per second on the edge', () => {
    expect(ride({ lateralG: 1.3 }).edge).toBeCloseTo(40);
    expect(ride({ lateralG: -1.5 }).edge).toBeCloseTo(40);
    expect(ride({ lateralG: 1 }).edge).toBe(0);
    expect(ride({ lateralG: 1.7 }).edge).toBe(0);
  });

  it('raises the multiplier by 0.25 a second without the brake, up to x5', () => {
    const score = createScore();
    expect(score.multiplier).toBe(1);
    scoreStep(score, level, 2);
    expect(score.multiplier).toBeCloseTo(1.5);
    scoreStep(score, level, 100);
    expect(score.multiplier).toBe(SCORING.multiplierMax);
    scoreStep(score, { ...level, distance: 10 }, 0.1);
    expect(score.distance).toBeCloseTo(50);
  });

  it('resets the multiplier to x1 when braking', () => {
    const score = createScore();
    scoreStep(score, level, 10);
    scoreStep(score, { ...level, braking: true }, 0.01);
    expect(score.multiplier).toBe(1);
  });

  it('gives the station bonus by distance from the stop marker', () => {
    expect(stationBonus(0)).toBe(1500);
    expect(stationBonus(2)).toBe(1500);
    expect(stationBonus(-2)).toBe(1500);
    expect(stationBonus(11)).toBe(750);
    expect(stationBonus(20)).toBe(0);
    expect(stationBonus(35)).toBe(0);
  });

  it('gives no station bonus unless the ride completed', () => {
    const score = createScore();
    expect(scoreBreakdown(score, true, 0).station).toBe(1500);
    expect(scoreBreakdown(score, false, 0).station).toBe(0);
  });

  it('is always a whole number of 0 or more', () => {
    for (let i = 0; i < 200; i++) {
      const score = createScore();
      for (let j = 0; j < 20; j++) {
        scoreStep(
          score,
          {
            distance: Math.random() * 3,
            braking: Math.random() < 0.3,
            onLift: Math.random() < 0.2,
            verticalG: Math.random() * 2 - 0.5,
            lateralG: Math.random() * 4 - 2,
          },
          Math.random() / 10,
        );
      }
      const { total } = scoreBreakdown(score, Math.random() < 0.5, Math.random() * 30 - 15);
      expect(Number.isInteger(total)).toBe(true);
      expect(total).toBeGreaterThanOrEqual(0);
    }
    expect(scoreBreakdown(createScore(), false, 0).total).toBe(0);
  });
});
