import { describe, expect, it } from 'vitest';
import {
  PARAMS,
  brakeFade,
  brakeGrip,
  createRide,
  energy,
  lateralG,
  step,
  verticalG,
  type Input,
  type Params,
} from './physics';
import { courseFromSegments, type Segment, type SegmentKind } from './track';

const coast: Input = { brake: false, lean: 0 };
const braking: Input = { brake: true, lean: 0 };
const lossless: Params = { ...PARAMS, rollingResistance: 0, drag: 0, brake: 0 };

function flat(n: number, kind: SegmentKind = 'track', height = 10): Segment[] {
  return Array.from({ length: n }, () => ({ height, curve: 0, kind }));
}

/** Smooth hills, 300 m long, between 2 m and 20 m. */
function hills(): Segment[] {
  return Array.from({ length: 100 }, (_, i) => ({
    height: 11 + 9 * Math.cos((i / 100) * Math.PI * 6),
    curve: 0,
    kind: 'track' as const,
  }));
}

function run(state: ReturnType<typeof createRide>, input: Input, seconds: number, params = PARAMS) {
  for (let t = 0; t < seconds; t += 1 / 60) step(state, input, 1 / 60, params);
}

describe('energy', () => {
  it('stays within 1% over hills with no losses', () => {
    const ride = createRide(courseFromSegments(hills()), 0);
    ride.v = 3;
    const start = energy(ride);
    let worst = 0;
    while (ride.s < 290 && !ride.ending) {
      step(ride, coast, 1 / 60, lossless);
      worst = Math.max(worst, Math.abs(energy(ride) - start) / start);
    }
    expect(ride.s).toBeGreaterThan(290);
    expect(worst).toBeLessThan(0.01);
  });

  it('never rises off the lift with losses on', () => {
    const ride = createRide(courseFromSegments(hills()), 0);
    ride.v = 3;
    let last = energy(ride);
    while (ride.s < 290 && !ride.ending) {
      step(ride, coast, 1 / 120);
      const now = energy(ride);
      expect(now).toBeLessThanOrEqual(last + 1e-9);
      last = now;
    }
  });
});

describe('lift', () => {
  it('keeps at least chain speed and never rolls back', () => {
    const segments = Array.from({ length: 30 }, (_, i) => ({
      height: i * 1.5,
      curve: 0,
      kind: 'lift' as const,
    }));
    const ride = createRide(courseFromSegments(segments), 0);
    let last = ride.s;
    for (let i = 0; i < 600; i++) {
      step(ride, i % 2 ? braking : coast, 1 / 60);
      expect(ride.v).toBeGreaterThanOrEqual(PARAMS.liftSpeed);
      expect(ride.s).toBeGreaterThanOrEqual(last);
      last = ride.s;
    }
  });
});

describe('brake', () => {
  it('slows the train and never reverses it', () => {
    const ride = createRide(courseFromSegments(flat(100)), 0);
    const free = createRide(courseFromSegments(flat(100)), 0);
    ride.v = free.v = 15;
    run(ride, braking, 1);
    run(free, coast, 1);
    expect(ride.v).toBeLessThan(free.v - 3);
    run(ride, braking, 10);
    expect(ride.v).toBe(0);
  });

  it('heats while braking and cools after', () => {
    const ride = createRide(courseFromSegments(flat(300)), 0);
    ride.v = 20;
    run(ride, braking, 1);
    const hot = ride.heat;
    expect(hot).toBeGreaterThan(0);
    run(ride, coast, 1);
    expect(ride.heat).toBeLessThan(hot);
  });

  it('fades from heat 0.7', () => {
    expect(brakeFade(0)).toBe(1);
    expect(brakeFade(0.7)).toBe(1);
    expect(brakeFade(0.85)).toBeCloseTo(0.65);
    expect(brakeFade(1)).toBeCloseTo(0.3);
  });

  it('brakes less on wet rails', () => {
    expect(brakeGrip(0)).toBe(1);
    expect(brakeGrip(1)).toBeCloseTo(0.6);
    const course = courseFromSegments(flat(100), { stormFull: 1 });
    const dry = createRide(courseFromSegments(flat(100)), 0);
    const wet = createRide(course, 30);
    dry.v = wet.v = 15;
    run(dry, braking, 1);
    run(wet, braking, 1);
    expect(wet.v).toBeGreaterThan(dry.v + 1);
  });
});

describe('g-forces', () => {
  it('feels v²·κ / g sideways, less leaning in and more leaning out', () => {
    expect(lateralG(20, 0.02, 0)).toBeCloseTo((400 * 0.02) / 9.81);
    expect(lateralG(20, 0.02, 1)).toBeCloseTo(lateralG(20, 0.02, 0) - 0.3);
    expect(lateralG(20, 0.02, -1)).toBeCloseTo(lateralG(20, 0.02, 0) + 0.3);
    expect(Math.abs(lateralG(20, -0.02, -1))).toBeLessThan(Math.abs(lateralG(20, -0.02, 0)));
  });

  it('is 1 g on level track, more in a valley and less over a crest', () => {
    expect(verticalG(0, 20, 0)).toBe(1);
    expect(verticalG(0, 20, 0.01)).toBeGreaterThan(1);
    expect(verticalG(0, 20, -0.01)).toBeLessThan(1);
  });

  it('measures the track it rides on', () => {
    const segments = flat(100).map((s, i) => ({ ...s, curve: i > 20 && i < 80 ? 0.02 : 0 }));
    const ride = createRide(courseFromSegments(segments), 120);
    ride.v = 10;
    step(ride, coast, PARAMS.subStep);
    expect(ride.lateralG).toBeCloseTo((ride.v * ride.v * 0.02) / 9.81, 5);
    expect(ride.verticalG).toBeCloseTo(1, 5);
  });
});

describe('endings', () => {
  function curveRide(speed: number) {
    const segments = flat(200).map((s) => ({ ...s, curve: 0.05 }));
    const ride = createRide(courseFromSegments(segments), 3);
    ride.v = speed;
    return ride;
  }

  it('derails only after 0.4 s too fast through a curve', () => {
    const ride = curveRide(25);
    run(ride, coast, 0.38);
    expect(ride.ending).toBeNull();
    run(ride, coast, 0.1);
    expect(ride.ending).toBe('derailed');
  });

  it('forgives a single lateral spike', () => {
    const ride = curveRide(25);
    for (let i = 0; i < 20; i++) {
      run(ride, coast, 0.3);
      ride.v = 10;
      run(ride, coast, 0.1);
      ride.v = 25;
    }
    expect(ride.ending).toBeNull();
  });

  it('leaves the rails only after 0.3 s of g below −0.25', () => {
    // A crest with κv ≈ −0.02: at 27 m/s, g is about 1 − 1.5 = −0.5.
    const segments = Array.from({ length: 120 }, (_, i) => ({
      height: 60 - 0.01 * (i * 3 - 180) ** 2,
      curve: 0,
      kind: 'track' as const,
    }));
    const ride = createRide(courseFromSegments(segments), 175);
    ride.v = 27;
    run(ride, coast, 0.28);
    expect(ride.verticalG).toBeLessThan(-0.25);
    expect(ride.ending).toBeNull();
    run(ride, coast, 0.05);
    expect(ride.ending).toBe('airborne');
  });

  it('stalls after 2 s under 0.5 m/s, but never on a lift or in a station', () => {
    const ride = createRide(courseFromSegments(flat(50)), 30);
    run(ride, coast, 1.9);
    expect(ride.ending).toBeNull();
    run(ride, coast, 0.2);
    expect(ride.ending).toBe('stalled');

    const station = createRide(courseFromSegments(flat(50, 'station'), { platformStart: 1e9 }), 30);
    run(station, coast, 5);
    expect(station.ending).toBeNull();
  });

  it('crashes into the buffers faster than 2 m/s', () => {
    const ride = createRide(courseFromSegments(flat(20, 'station'), { platformStart: 1e9 }), 50);
    ride.v = 5;
    run(ride, coast, 3);
    expect(ride.ending).toBe('crashed');
  });

  it('completes the ride when it stops on the platform', () => {
    const ride = createRide(courseFromSegments(flat(40, 'station'), { platformStart: 60 }), 61);
    ride.v = 6;
    run(ride, braking, 5);
    expect(ride.ending).toBe('complete');
    expect(ride.s).toBeGreaterThan(60);
  });

  it('changes nothing after an ending', () => {
    const ride = curveRide(25);
    run(ride, coast, 1);
    expect(ride.ending).toBe('derailed');
    const before = JSON.stringify({ ...ride, course: null });
    run(ride, braking, 2);
    expect(JSON.stringify({ ...ride, course: null })).toBe(before);
  });
});

describe('fixed steps', () => {
  it('gives the same ride for one slow frame as for many fast ones', () => {
    const slow = createRide(courseFromSegments(hills()), 0);
    const fast = createRide(courseFromSegments(hills()), 0);
    slow.v = fast.v = 8;
    step(slow, coast, 0.5);
    for (let i = 0; i < 60; i++) step(fast, coast, 0.5 / 60);
    expect(slow.s).toBeCloseTo(fast.s, 6);
    expect(slow.v).toBeCloseTo(fast.v, 6);
  });
});
