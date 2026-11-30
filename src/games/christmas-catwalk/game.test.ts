import { describe, expect, it } from 'vitest';
import {
  DANCER_GAP,
  GOOD_WINDOW,
  MAX_MULTIPLIER,
  OUTFITS,
  PERFECT_WINDOW,
  POINTS,
  PRESS_REACH,
  ROUND_SECONDS,
  SNOW,
  SPEED,
  SPOTLIGHT_X,
  createLineup,
  createState,
  judgeTiming,
  moveForKey,
  multiplierFor,
  pointsFor,
  press,
  snowDensity,
  speedAt,
  step,
  type CatwalkState,
  type Dancer,
} from './game';

/** A repeatable stand-in for Math.random. */
function seeded(seed = 1) {
  let value = seed;
  return () => {
    value = (value * 16807) % 2147483647;
    return (value - 1) / 2147483646;
  };
}

function dancer(overrides: Partial<Dancer> = {}): Dancer {
  return {
    x: SPOTLIGHT_X,
    move: 'up',
    outfit: 'santa-suit',
    dance: 'bob',
    showstopper: false,
    ...overrides,
  };
}

function stateWith(...dancers: Dancer[]): CatwalkState {
  return { ...createState(seeded()), dancers };
}

describe('christmas catwalk', () => {
  it('starts a 60 second round with no score', () => {
    const state = createState(seeded());
    expect(state.score).toBe(0);
    expect(state.combo).toBe(0);
    expect(state.elapsed).toBe(0);
    expect(state.phase).toBe('playing');
    expect(state.counts).toEqual({ perfect: 0, good: 0, miss: 0 });
  });

  it('builds the same line-up from the same random function', () => {
    expect(createLineup(30, seeded(7))).toEqual(createLineup(30, seeded(7)));
  });

  it('queues the line-up off stage to the right, one gap apart', () => {
    const lineup = createLineup(5, seeded());
    for (const [i, d] of lineup.entries()) {
      expect(d.x).toBeGreaterThan(SPOTLIGHT_X);
      if (i > 0) expect(d.x - lineup[i - 1].x).toBe(DANCER_GAP);
    }
  });

  it('dresses the line-up in all six outfits', () => {
    const outfits = new Set(createLineup(120, seeded(3)).map((d) => d.outfit));
    expect(outfits.size).toBe(6);
    expect(OUTFITS).toHaveLength(5);
  });

  it('makes every tenth dancer a showstopper in gold sequins', () => {
    const lineup = createLineup(30, seeded());
    const showstoppers = lineup.flatMap((d, i) => (d.showstopper ? [i + 1] : []));
    expect(showstoppers).toEqual([10, 20, 30]);
    for (const d of lineup) expect(d.outfit === 'gold-sequins').toBe(d.showstopper);
  });

  describe('timing', () => {
    it('is perfect up to and including the edge of the inner window', () => {
      expect(judgeTiming(SPOTLIGHT_X)).toBe('perfect');
      expect(judgeTiming(SPOTLIGHT_X + PERFECT_WINDOW)).toBe('perfect');
      expect(judgeTiming(SPOTLIGHT_X - PERFECT_WINDOW)).toBe('perfect');
    });

    it('is good just past the inner window, up to the edge of the outer window', () => {
      expect(judgeTiming(SPOTLIGHT_X + PERFECT_WINDOW + 0.01)).toBe('good');
      expect(judgeTiming(SPOTLIGHT_X + GOOD_WINDOW)).toBe('good');
      expect(judgeTiming(SPOTLIGHT_X - GOOD_WINDOW)).toBe('good');
    });

    it('is a miss just past the outer window', () => {
      expect(judgeTiming(SPOTLIGHT_X + GOOD_WINDOW + 0.01)).toBe('miss');
      expect(judgeTiming(SPOTLIGHT_X - GOOD_WINDOW - 0.01)).toBe('miss');
    });
  });

  describe('pressing a move', () => {
    it('scores a perfect hit on the matching key', () => {
      const state = stateWith(dancer());
      expect(press(state, 'up')).toBe('perfect');
      expect(state.score).toBe(POINTS.perfect);
      expect(state.combo).toBe(1);
      expect(state.counts.perfect).toBe(1);
    });

    it('scores a good hit inside the outer window', () => {
      const state = stateWith(dancer({ x: SPOTLIGHT_X + GOOD_WINDOW }));
      expect(press(state, 'up')).toBe('good');
      expect(state.score).toBe(POINTS.good);
    });

    it('misses on the wrong key, even dead centre', () => {
      const state = stateWith(dancer());
      state.combo = 7;
      expect(press(state, 'left')).toBe('miss');
      expect(state.score).toBe(0);
      expect(state.combo).toBe(0);
      expect(state.counts.miss).toBe(1);
    });

    it('misses a press that is in reach but outside the outer window', () => {
      const state = stateWith(dancer({ x: SPOTLIGHT_X + GOOD_WINDOW + 10 }));
      expect(press(state, 'up')).toBe('miss');
    });

    it('does nothing when no dancer is within reach', () => {
      const state = stateWith(dancer({ x: SPOTLIGHT_X + PRESS_REACH + 1 }));
      expect(press(state, 'up')).toBeNull();
      expect(state.counts).toEqual({ perfect: 0, good: 0, miss: 0 });
      expect(state.dancers[0].judgement).toBeUndefined();
    });

    it('scores each dancer once: a second press does nothing', () => {
      const state = stateWith(dancer());
      press(state, 'up');
      expect(press(state, 'up')).toBeNull();
      expect(press(state, 'left')).toBeNull();
      expect(state.score).toBe(POINTS.perfect);
      expect(state.combo).toBe(1);
      expect(state.counts).toEqual({ perfect: 1, good: 0, miss: 0 });
    });

    it('judges the waiting dancer nearest the spotlight', () => {
      const near = dancer({ x: SPOTLIGHT_X + 5 });
      const far = dancer({ x: SPOTLIGHT_X + 60, move: 'down' });
      const state = stateWith(far, near);
      expect(press(state, 'up')).toBe('perfect');
      expect(near.judgement).toBe('perfect');
      expect(far.judgement).toBeUndefined();
    });

    it('triples the points for a showstopper', () => {
      const state = stateWith(dancer({ showstopper: true }));
      press(state, 'up');
      expect(state.score).toBe(POINTS.perfect * 3);
      expect(pointsFor('good', 0, true)).toBe(POINTS.good * 3);
      expect(pointsFor('miss', 20, true)).toBe(0);
    });

    it('stacks the showstopper with the multiplier', () => {
      expect(pointsFor('perfect', 20, true)).toBe(POINTS.perfect * MAX_MULTIPLIER * 3);
    });

    it('ignores presses once the round is over', () => {
      const state = stateWith(dancer());
      state.phase = 'over';
      expect(press(state, 'up')).toBeNull();
    });
  });

  describe('combos', () => {
    it('raises the multiplier every 5 hits in a row, capped at x4', () => {
      expect([0, 4, 5, 9, 10, 14, 15, 19, 20, 100].map(multiplierFor)).toEqual([
        1, 1, 2, 2, 3, 3, 4, 4, 4, 4,
      ]);
    });

    it('scores the sixth hit in a row at x2 and the sixteenth onwards at x4', () => {
      const state = stateWith();
      const points: number[] = [];
      for (let i = 0; i < 25; i++) {
        state.dancers = [dancer()];
        const before = state.score;
        press(state, 'up');
        points.push(state.score - before);
      }
      expect(points[4]).toBe(POINTS.perfect);
      expect(points[5]).toBe(POINTS.perfect * 2);
      expect(points[15]).toBe(POINTS.perfect * 4);
      expect(points[24]).toBe(POINTS.perfect * 4);
      expect(state.bestCombo).toBe(25);
    });

    it('resets the combo and multiplier on a miss, keeping the best combo', () => {
      const state = stateWith();
      state.combo = 12;
      state.bestCombo = 12;
      state.dancers = [dancer()];
      press(state, 'down');
      expect(state.combo).toBe(0);
      expect(multiplierFor(state.combo)).toBe(1);
      expect(state.bestCombo).toBe(12);
      state.dancers = [dancer()];
      press(state, 'up');
      expect(state.score).toBe(POINTS.perfect);
    });
  });

  describe('stepping', () => {
    it('scrolls dancers to the left', () => {
      const d = dancer({ x: 700 });
      const state = stateWith(d);
      step(state, 0.5, seeded());
      expect(d.x).toBeCloseTo(700 - speedAt(0) * 0.5);
    });

    it('misses a dancer who leaves the spotlight with no key press, once', () => {
      const d = dancer({ x: SPOTLIGHT_X - GOOD_WINDOW + 1 });
      const state = stateWith(d);
      state.combo = 6;
      step(state, 0.05, seeded());
      expect(d.judgement).toBe('miss');
      expect(state.counts.miss).toBe(1);
      expect(state.combo).toBe(0);
      for (let i = 0; i < 20; i++) step(state, 0.05, seeded());
      expect(state.counts.miss).toBe(1);
    });

    it('does not count a passing miss for a dancer already judged', () => {
      const d = dancer();
      const state = stateWith(d);
      press(state, 'up');
      for (let i = 0; i < 20; i++) step(state, 0.05, seeded());
      expect(state.counts).toEqual({ perfect: 1, good: 0, miss: 0 });
    });

    it('ends the round after 60 seconds', () => {
      const state = createState(seeded());
      step(state, ROUND_SECONDS - 0.01, seeded());
      expect(state.phase).toBe('playing');
      step(state, 0.01, seeded());
      expect(state.phase).toBe('over');
      expect(state.elapsed).toBe(ROUND_SECONDS);
    });

    it('counts every dancer that reached the spotlight in an unplayed round as missed', () => {
      const state = createState(seeded());
      while (state.phase === 'playing') step(state, 0.05, seeded());
      expect(state.counts.miss).toBeGreaterThan(50);
      expect(state.counts.perfect + state.counts.good).toBe(0);
      expect(state.score).toBe(0);
    });
  });

  describe('speed', () => {
    it('starts slow, rises through the round and stays under the cap', () => {
      expect(speedAt(0)).toBe(SPEED.start);
      expect(speedAt(10)).toBeGreaterThan(speedAt(5));
      for (let t = 0; t <= 120; t += 0.5) {
        expect(speedAt(t)).toBeGreaterThanOrEqual(SPEED.start);
        expect(speedAt(t)).toBeLessThanOrEqual(SPEED.max);
      }
      expect(speedAt(ROUND_SECONDS)).toBe(SPEED.max);
    });
  });

  describe('snow', () => {
    it('falls lightly with no combo and gets heavier as the combo grows', () => {
      expect(snowDensity(0)).toBe(SNOW.light);
      expect(snowDensity(10)).toBeGreaterThan(snowDensity(5));
    });

    it('stays within its limits', () => {
      for (let combo = 0; combo <= 500; combo++) {
        expect(snowDensity(combo)).toBeGreaterThanOrEqual(SNOW.light);
        expect(snowDensity(combo)).toBeLessThanOrEqual(SNOW.max);
      }
      expect(snowDensity(1000)).toBe(SNOW.max);
    });

    it('snows the whole round, and goes back to a light fall after a miss', () => {
      const random = seeded();
      const state = stateWith();
      state.combo = 40;
      for (let i = 0; i < 100; i++) step(state, 0.01, random);
      expect(state.flakes.length).toBe(snowDensity(40));
      state.dancers = [dancer()];
      press(state, 'left');
      step(state, 0.01, random);
      expect(state.flakes.length).toBe(SNOW.light);
    });
  });

  it('maps the arrow keys and WASD to moves', () => {
    expect(['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].map(moveForKey)).toEqual([
      'left',
      'up',
      'right',
      'down',
    ]);
    expect(['a', 'w', 'd', 's', 'W'].map(moveForKey)).toEqual([
      'left',
      'up',
      'right',
      'down',
      'up',
    ]);
    expect(moveForKey('x')).toBeUndefined();
  });
});
