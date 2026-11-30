import { describe, expect, it } from 'vitest';
import { autopilot, driveRide } from './autopilot';
import { createCourse } from './course';
import { createRide } from './physics';
import { courseFromSegments } from './track';

const seeds = Array.from({ length: 20 }, (_, i) => i + 1);

describe('balance', () => {
  it.each(seeds)('seed %i: never braking, always braking and the autopilot', (seed) => {
    const course = createCourse(seed);

    const never = driveRide(course, () => ({ brake: false, lean: 0 }));
    expect(never.ending).not.toBeNull();
    expect(never.ending).not.toBe('complete');

    const always = driveRide(course, () => ({ brake: true, lean: 0 }));
    expect(always.ending).not.toBeNull();
    expect(always.ending).not.toBe('complete');

    const auto = driveRide(course, autopilot);
    expect(auto.ending).toBe('complete');
    expect(auto.s).toBeGreaterThanOrEqual(course.platformStart);
    expect(auto.s).toBeLessThanOrEqual(course.length);
  });
});

describe('autopilot', () => {
  it('leans into curves', () => {
    const right = courseFromSegments(
      Array.from({ length: 50 }, () => ({ height: 5, curve: 0.03, kind: 'track' as const })),
    );
    const left = courseFromSegments(
      Array.from({ length: 50 }, () => ({ height: 5, curve: -0.03, kind: 'track' as const })),
    );
    expect(autopilot(createRide(right, 30)).lean).toBe(1);
    expect(autopilot(createRide(left, 30)).lean).toBe(-1);
  });

  it('brakes before a curve it would take too fast, and not before a gentle one', () => {
    const segments = Array.from({ length: 80 }, (_, i) => ({
      height: 5,
      curve: i >= 20 ? 0.05 : 0,
      kind: 'track' as const,
    }));
    const course = courseFromSegments(segments, { stopMarker: 1e9 });
    const fast = createRide(course, 30);
    fast.v = 25;
    expect(autopilot(fast).brake).toBe(true);
    const slow = createRide(course, 30);
    slow.v = 8;
    expect(autopilot(slow).brake).toBe(false);
  });

  it('stops at the stop marker', () => {
    const ride = driveRide(createCourse(4), autopilot);
    expect(Math.abs(ride.s - ride.course.stopMarker)).toBeLessThan(2);
  });
});
