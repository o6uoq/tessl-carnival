import { describe, expect, it } from 'vitest';
import {
  COOL_RATE,
  DRINK_POINTS,
  FILL_LINES,
  PAUSE_TIME,
  POUR_RATE,
  ROUND_TIME,
  SCALD_PENALTY,
  createState,
  drinkScore,
  pourScore,
  press,
  release,
  step,
} from './game';

describe('mulled wine', () => {
  it('starts with an empty mug, a full clock and no score', () => {
    const state = createState();
    expect(state.phase).toBe('pouring');
    expect(state.level).toBe(0);
    expect(state.fillLine).toBe(FILL_LINES[0]);
    expect(state.timeLeft).toBe(ROUND_TIME);
    expect(state.score).toBe(0);
  });

  it('fills the mug only while you hold', () => {
    const state = createState();
    step(state, 0.5);
    expect(state.level).toBe(0);
    press(state);
    step(state, 0.5);
    expect(state.level).toBeCloseTo(POUR_RATE * 0.5);
  });

  it('scores the most for a pour that stops on the line', () => {
    expect(pourScore(0.7, 0.7)).toBe(50);
    expect(pourScore(0.6, 0.7)).toBe(30);
    expect(pourScore(0.8, 0.7)).toBe(30);
    expect(pourScore(0.3, 0.7)).toBe(0);
  });

  it('scores the pour on release and moves on to drinking', () => {
    const state = createState();
    state.level = state.fillLine;
    press(state);
    release(state);
    expect(state.score).toBe(50);
    expect(state.phase).toBe('drinking');
    expect(state.poured).toBe(state.fillLine);
    expect(state.heat).toBe(1);
  });

  it('ignores a release before anything is poured', () => {
    const state = createState();
    press(state);
    release(state);
    expect(state.phase).toBe('pouring');
    expect(state.score).toBe(0);
  });

  it('spills an overfilled mug for no points, then brings the next mug', () => {
    const state = createState();
    state.level = 0.99;
    press(state);
    step(state, 0.1);
    expect(state.phase).toBe('spilled');
    expect(state.score).toBe(0);
    step(state, PAUSE_TIME);
    expect(state.phase).toBe('pouring');
    expect(state.level).toBe(0);
    expect(state.mug).toBe(2);
    expect(state.fillLine).toBe(FILL_LINES[1]);
  });

  it('scalds you for drinking while it is still hot', () => {
    const state = createState();
    state.phase = 'drinking';
    state.level = 0.7;
    state.poured = 0.7;
    state.score = 30;
    press(state);
    step(state, 0.01);
    expect(state.score).toBe(30 - SCALD_PENALTY);
    expect(state.holding).toBe(false);
    expect(state.level).toBe(0.7);
    expect(state.pause).toBe(PAUSE_TIME);
  });

  it('never takes the score below zero for a scald', () => {
    const state = createState();
    state.phase = 'drinking';
    state.level = 0.5;
    press(state);
    step(state, 0.01);
    expect(state.score).toBe(0);
  });

  it('cools the mug while you wait', () => {
    const state = createState();
    state.phase = 'drinking';
    state.level = 0.5;
    step(state, 0.5);
    expect(state.heat).toBeCloseTo(1 - COOL_RATE * 0.5);
  });

  it('scores a mug drunk to the bottom and brings the next one', () => {
    const state = createState();
    state.phase = 'drinking';
    state.level = 0.05;
    state.poured = 1;
    state.heat = 0;
    press(state);
    step(state, 0.5);
    expect(state.score).toBe(DRINK_POINTS);
    expect(state.drunk).toBe(1);
    expect(state.phase).toBe('pouring');
    expect(state.level).toBe(0);
  });

  it('scores less for drinking a mug poured short', () => {
    expect(drinkScore(1)).toBe(DRINK_POINTS);
    expect(drinkScore(0.5)).toBe(15);
  });

  it('ends the round when the clock runs out, and then stops changing', () => {
    const state = createState();
    press(state);
    step(state, ROUND_TIME);
    expect(state.phase).toBe('over');
    const score = state.score;
    press(state);
    step(state, 1);
    expect(state.score).toBe(score);
    expect(state.holding).toBe(false);
  });
});
