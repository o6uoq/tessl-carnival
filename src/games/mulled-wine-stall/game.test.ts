import { describe, expect, it } from 'vitest';
import {
  BOIL_HEAT,
  BOIL_RESET,
  HEAT_DRIFT,
  INGREDIENT_POINTS,
  MULL_MIN,
  NO_CONTROLS,
  PERFECT_BATCH_BONUS,
  POT_TOP,
  POT_WIDTH,
  ROUND_TIME,
  SPOILER_CHILL,
  SPOILER_PENALTY,
  START_HEAT,
  catchItem,
  createState,
  fallSpeed,
  heatZone,
  isCaught,
  movePot,
  multiplier,
  newRecipe,
  step,
  updateHeat,
  type MulledWineStallState,
} from './game';

const mulling = (): MulledWineStallState => {
  const state = createState(() => 0);
  state.recipe = ['orange', 'cinnamon', 'clove'];
  state.heat = 0.5;
  return state;
};

describe('mulled wine stall', () => {
  it('starts a 60 second round with a mulling pot and a three ingredient recipe', () => {
    const state = createState();
    expect(state.timeLeft).toBe(ROUND_TIME);
    expect(state.score).toBe(0);
    expect(heatZone(state.heat)).toBe('mulling');
    expect(state.heat).toBe(START_HEAT);
    expect(new Set(state.recipe).size).toBe(3);
  });

  it('scores an ingredient caught in a mulling pot', () => {
    const state = mulling();
    catchItem(state, 'honey');
    expect(state.score).toBe(INGREDIENT_POINTS);
    expect(state.streak).toBe(1);
  });

  it('scores nothing for an ingredient caught in a cold pot', () => {
    const state = mulling();
    state.heat = MULL_MIN - 0.01;
    catchItem(state, 'honey');
    expect(state.score).toBe(0);
    expect(state.streak).toBe(0);
  });

  it('takes points off, cools the pot and breaks the streak for a spoiler', () => {
    const state = mulling();
    state.score = 50;
    state.streak = 4;
    catchItem(state, 'sock');
    expect(state.score).toBe(50 - SPOILER_PENALTY);
    expect(state.heat).toBeCloseTo(0.5 - SPOILER_CHILL);
    expect(state.streak).toBe(0);
  });

  it('never takes the score below zero', () => {
    const state = mulling();
    catchItem(state, 'ice');
    expect(state.score).toBe(0);
  });

  it('builds the multiplier from x1 to x3 and no higher', () => {
    expect(multiplier(0)).toBe(1);
    expect(multiplier(4)).toBe(1);
    expect(multiplier(5)).toBe(2);
    expect(multiplier(10)).toBe(3);
    expect(multiplier(50)).toBe(3);
  });

  it('multiplies an ingredient by the streak', () => {
    const state = mulling();
    state.streak = 10;
    catchItem(state, 'honey');
    expect(state.score).toBe(INGREDIENT_POINTS * 3);
  });

  it('brews a perfect batch for the recipe in order, and deals a new recipe', () => {
    const state = mulling();
    for (const kind of ['orange', 'cinnamon', 'clove'] as const) catchItem(state, kind, () => 0.9);
    expect(state.score).toBe(INGREDIENT_POINTS * 3 + PERFECT_BATCH_BONUS);
    expect(state.batches).toBe(1);
    expect(state.recipeProgress).toBe(0);
    expect(state.recipe).not.toEqual(['orange', 'cinnamon', 'clove']);
  });

  it('breaks the recipe order on a wrong ingredient', () => {
    const state = mulling();
    catchItem(state, 'orange');
    catchItem(state, 'honey');
    expect(state.recipeProgress).toBe(0);
    catchItem(state, 'cinnamon');
    catchItem(state, 'clove');
    expect(state.batches).toBe(0);
  });

  it('restarts the recipe when the wrong ingredient is its first one', () => {
    const state = mulling();
    catchItem(state, 'orange');
    catchItem(state, 'orange');
    expect(state.recipeProgress).toBe(1);
  });

  it('gives no bonus for a batch finished in a cold pot', () => {
    const state = mulling();
    state.heat = 0.1;
    for (const kind of ['orange', 'cinnamon', 'clove'] as const) catchItem(state, kind);
    expect(state.batches).toBe(1);
    expect(state.score).toBe(0);
  });

  it('lets the heat drift down, and clamps it at zero', () => {
    const state = mulling();
    updateHeat(state, false, 1);
    expect(state.heat).toBeCloseTo(0.5 - HEAT_DRIFT);
    updateHeat(state, false, 100);
    expect(state.heat).toBe(0);
  });

  it('raises the heat while stoking, and clamps it at one before boiling over', () => {
    const state = mulling();
    updateHeat(state, true, 1);
    expect(state.heat).toBeGreaterThan(0.5);
    state.heat = 0.99;
    updateHeat(state, true, 100);
    expect(state.heat).toBeLessThanOrEqual(1);
    expect(state.boilOvers).toBe(1);
  });

  it('boils over at the top of the gauge, resetting the streak and the heat', () => {
    const state = mulling();
    state.streak = 7;
    state.heat = BOIL_HEAT - 0.001;
    updateHeat(state, true, 1);
    expect(state.streak).toBe(0);
    expect(state.heat).toBe(BOIL_RESET);
    expect(state.boilOvers).toBe(1);
  });

  it('catches an item that reaches the pot rim over the pot', () => {
    expect(isCaught({ kind: 'honey', x: 400, y: POT_TOP + 5 }, 400)).toBe(true);
    expect(isCaught({ kind: 'honey', x: 400 + POT_WIDTH, y: POT_TOP + 5 }, 400)).toBe(false);
    expect(isCaught({ kind: 'honey', x: 400, y: POT_TOP - 30 }, 400)).toBe(false);
  });

  it('scores an item that falls into the pot during a step', () => {
    const state = mulling();
    state.spawnTimer = 10;
    state.items = [{ kind: 'honey', x: state.potX, y: POT_TOP - 1 }];
    step(state, 0.05, NO_CONTROLS, () => 0.99);
    expect(state.items).toHaveLength(0);
    expect(state.score).toBe(INGREDIENT_POINTS);
  });

  it('moves the pot with the keys and towards the mouse, staying on the counter', () => {
    const state = mulling();
    const start = state.potX;
    movePot(state, { ...NO_CONTROLS, right: true }, 0.1);
    expect(state.potX).toBeGreaterThan(start);
    movePot(state, { ...NO_CONTROLS, pointerX: start }, 1);
    expect(state.potX).toBe(start);
    movePot(state, { ...NO_CONTROLS, left: true }, 100);
    expect(state.potX).toBe(POT_WIDTH / 2);
  });

  it('drops things faster as the round goes on', () => {
    expect(fallSpeed(30)).toBeGreaterThan(fallSpeed(0));
  });

  it('ends the round when the timer runs out', () => {
    const state = mulling();
    state.timeLeft = 0.01;
    step(state, 0.05);
    expect(state.phase).toBe('over');
    expect(state.timeLeft).toBe(0);
  });

  it('deals recipes of three different ingredients', () => {
    expect(new Set(newRecipe(() => 0)).size).toBe(3);
    expect(new Set(newRecipe(() => 0.999)).size).toBe(3);
  });
});
