import { describe, expect, it } from 'vitest';
import { COURSE, createCourse } from './course';
import { SEGMENT_LENGTH, stormAt, type Course } from './track';

const seeds = Array.from({ length: 20 }, (_, i) => i + 1);
const courses = new Map<number, Course>(seeds.map((seed) => [seed, createCourse(seed)]));

function part(course: Course, name: string) {
  const found = course.parts.find((p) => p.name === name);
  if (!found) throw new Error(`no ${name}`);
  return found;
}

/** Node heights: the start of every segment, then the end of the last. */
function nodes(course: Course) {
  const heights = course.segments.map((s) => s.height);
  return [...heights, heights[heights.length - 1]];
}

describe('course', () => {
  it('is the same for the same seed and differs between seeds', () => {
    expect(JSON.stringify(createCourse(7))).toBe(JSON.stringify(courses.get(7)));
    expect(JSON.stringify(courses.get(1))).not.toBe(JSON.stringify(courses.get(2)));
  });

  it.each(seeds)('seed %i is 1,800 to 2,600 m long, in the right order', (seed) => {
    const course = courses.get(seed)!;
    expect(course.length).toBeGreaterThanOrEqual(COURSE.minLength);
    expect(course.length).toBeLessThanOrEqual(COURSE.maxLength);
    expect(course.parts.map((p) => p.name)).toEqual([
      'station',
      'lift 1',
      'elements 1',
      'lift 2',
      'elements 2',
      'brake run',
      'platform',
    ]);
    for (let i = 1; i < course.parts.length; i++) {
      expect(course.parts[i].start).toBe(course.parts[i - 1].end);
    }
    expect(course.parts[course.parts.length - 1].end).toBe(course.length);

    const top = (name: string) => course.segments[part(course, name).end / SEGMENT_LENGTH].height;
    expect(Math.abs(top('lift 1') - 32)).toBeLessThanOrEqual(2);
    expect(Math.abs(top('lift 2') - 24)).toBeLessThanOrEqual(2);

    for (const name of ['elements 1', 'elements 2']) {
      const { start, end } = part(course, name);
      const inside = course.elements.filter((e) => e.start >= start && e.end <= end);
      expect(inside[0].name).toBe('first drop');
      expect(inside.length).toBeGreaterThan(1);
    }
  });

  it.each(seeds)('seed %i ends with a straight, level brake run and a platform', (seed) => {
    const course = courses.get(seed)!;
    const brakeRun = part(course, 'brake run');
    const platform = part(course, 'platform');
    expect(brakeRun.end - brakeRun.start).toBe(COURSE.brakeRun);
    expect(platform.end - platform.start).toBe(COURSE.platform);
    expect(course.platformStart).toBe(platform.start);
    expect(course.stopMarker).toBe(course.length - COURSE.markerToBuffers);
    const tail = course.segments.slice(brakeRun.start / SEGMENT_LENGTH);
    for (const segment of tail) {
      expect(segment.curve).toBe(0);
      expect(segment.height).toBeCloseTo(COURSE.stationHeight, 9);
    }
    expect(tail.slice(0, 20).every((s) => s.kind === 'brake-run')).toBe(true);
    expect(tail.slice(20).every((s) => s.kind === 'station')).toBe(true);
  });

  it.each(seeds)('seed %i has every crest lower than the one before it', (seed) => {
    const course = courses.get(seed)!;
    const heights = nodes(course);
    for (const name of ['elements 1', 'elements 2']) {
      const { start, end } = part(course, name);
      let last = heights[start / SEGMENT_LENGTH];
      for (let i = start / SEGMENT_LENGTH + 1; i < end / SEGMENT_LENGTH; i++) {
        const crest = heights[i] > heights[i - 1] && heights[i] >= heights[i + 1];
        if (!crest) continue;
        expect(heights[i]).toBeLessThan(last);
        last = heights[i];
      }
    }
  });

  it.each(seeds)('seed %i eases its heights and curves with no kinks', (seed) => {
    const course = courses.get(seed)!;
    for (let i = 1; i < course.segments.length; i++) {
      expect(Math.abs(course.slopes[i] - course.slopes[i - 1])).toBeLessThan(0.25);
      expect(Math.abs(course.segments[i].curve - course.segments[i - 1].curve)).toBeLessThan(0.02);
    }
    expect(Math.max(...course.slopes.map(Math.abs))).toBeLessThan(Math.PI / 3);
  });

  it('builds the storm from the first station to the top of lift 2', () => {
    const course = courses.get(3)!;
    expect(stormAt(course, 0)).toBe(0);
    expect(stormAt(course, part(course, 'lift 2').end)).toBe(1);
    expect(stormAt(course, course.length)).toBe(1);
    expect(stormAt(course, part(course, 'lift 2').start)).toBeLessThan(1);
  });

  it('uses every element across seeds, to both sides', () => {
    const all = [...courses.values()].flatMap((c) => c.elements);
    const names = new Set(all.map((e) => e.name));
    expect(names.size).toBe(8);
    const sides = new Set(all.map((e) => e.direction));
    expect(sides).toEqual(new Set(['left', 'right', null]));
  });
});
