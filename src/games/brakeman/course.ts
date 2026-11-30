/** Builds a course from a seed. Plain functions: no canvas, DOM or sound. */
import { AUTOPILOT, autopilot, driveRide } from './autopilot';
import { PARAMS } from './physics';
import { seededRandom } from './random';
import {
  SEGMENT_LENGTH,
  courseFromSegments,
  type Course,
  type CourseElement,
  type CoursePart,
  type ElementName,
  type PartName,
  type Segment,
  type SegmentKind,
} from './track';

export const COURSE = {
  ground: 2,
  stationHeight: 4,
  stationLength: 30,
  lift1Top: 32,
  lift2Base: 3,
  lift2Top: 24,
  brakeRun: 60,
  platform: 42,
  /** The stop marker is this far before the buffers, m. */
  markerToBuffers: 10,
  minLength: 1800,
  maxLength: 2600,
  /** Height of energy a crest keeps in hand, m: about 8 m/s over the top. */
  crestMargin: 2.5,
  /** Length of a height change, per metre of height. */
  easeLength: 4,
  /** The tightest vertical curvature a height change may have, 1/m. */
  maxBend: 0.06,
  /** Lowest last crest before lift 2, and before the brake run. */
  lastCrest: [7, 9],
};

/** Smootherstep: eases in and out with no jump in slope or curvature. */
export function ease(t: number): number {
  const x = Math.min(Math.max(t, 0), 1);
  return x * x * x * (10 + x * (-15 + 6 * x));
}

/**
 * How long a height change of `rise` metres takes: `factor` metres per metre,
 * and never so short that its vertical curvature passes `maxBend`.
 * Smootherstep bends hardest at about 5.77·rise / length².
 */
function easeLength(rise: number, factor: number): number {
  return Math.max(rise * factor, Math.sqrt((5.77 * rise) / COURSE.maxBend), 12);
}

/** A curve that eases in over its first part and out over its last. */
function bendProfile(curve: number, length: number): (t: number) => number {
  const ramp = Math.min(0.35, 24 / length);
  return (t) => {
    if (t < ramp) return curve * ease(t / ramp);
    if (t > 1 - ramp) return curve * ease((1 - t) / ramp);
    return curve;
  };
}

class Builder {
  segments: Segment[] = [];
  parts: CoursePart[] = [];
  elements: CourseElement[] = [];
  h: number;
  /** Estimated energy, as the height the train could coast up to, m. */
  head: number;
  private estimated = 0;
  private readonly random: () => number;

  constructor(random: () => number, height: number) {
    this.random = random;
    this.h = height;
    this.head = height;
  }

  get length() {
    return this.segments.length * SEGMENT_LENGTH;
  }

  between(low: number, high: number) {
    return low + (high - low) * this.random();
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.random() * items.length)];
  }

  move(length: number, to: number, kind: SegmentKind = 'track', curve?: (t: number) => number) {
    const n = Math.max(1, Math.round(length / SEGMENT_LENGTH));
    const from = this.h;
    for (let j = 0; j < n; j++) {
      this.segments.push({
        height: from + (to - from) * ease(j / n),
        curve: curve ? curve((j + 0.5) / n) : 0,
        kind,
      });
    }
    this.h = to;
  }

  /** Changes height over a smooth length that grows with the change. */
  heightTo(to: number, factor = COURSE.easeLength, kind: SegmentKind = 'track') {
    this.move(easeLength(Math.abs(to - this.h), factor), to, kind);
  }

  part(name: PartName, build: () => void) {
    const start = this.length;
    build();
    this.parts.push({ name, start, end: this.length });
  }

  /**
   * Updates the energy estimate over the segments built so far: losses along
   * the way, and a cap wherever the autopilot would brake for a g-force limit.
   */
  estimate() {
    const { g, rollingResistance, drag, leanG, lateralLimit, verticalLimit } = PARAMS;
    const heights = [...this.segments.map((s) => s.height), this.h];
    const sin = (i: number) => (heights[i + 1] - heights[i]) / SEGMENT_LENGTH;
    const theta = (i: number) => Math.asin(Math.min(Math.max(sin(i), -1), 1));
    for (let i = this.estimated; i < this.segments.length - 1; i++) {
      const segment = this.segments[i];
      const h = segment.height;
      if (segment.kind === 'lift') {
        this.head = Math.max(this.head, h + PARAMS.liftSpeed ** 2 / (2 * g));
        continue;
      }
      const v2 = 2 * g * Math.max(this.head - h, 0.2);
      this.head -= SEGMENT_LENGTH * (rollingResistance + (drag * v2) / g) * 1.1;
      let cap = Infinity;
      if (segment.curve !== 0) {
        const felt = AUTOPILOT.caution * lateralLimit + leanG;
        cap = (felt * g) / Math.abs(segment.curve);
      }
      if (i > 0) {
        const kv = (theta(i + 1) - theta(i - 1)) / (2 * SEGMENT_LENGTH);
        if (kv < 0) {
          const room = Math.cos(theta(i)) - (1 - AUTOPILOT.caution * (1 - verticalLimit));
          cap = Math.min(cap, (Math.max(room, 0) * g) / -kv);
        }
      }
      this.head = Math.min(this.head, h + cap / (2 * g));
    }
    this.estimated = Math.max(this.segments.length - 1, this.estimated);
  }

  /** The highest next crest the train can climb from here with energy in hand. */
  nextCrest(previous: number, factor = COURSE.easeLength) {
    this.estimate();
    const { g, rollingResistance, drag } = PARAMS;
    let crest = previous;
    for (let i = 0; i < 4; i++) {
      const length = easeLength(crest - this.h, factor);
      const v2 = 2 * g * Math.max(this.head - (this.h + crest) / 2, 1);
      const loss = length * (rollingResistance + (drag * v2) / g) * 1.2;
      crest = Math.min(previous - 1, this.head - loss - COURSE.crestMargin);
    }
    return crest;
  }
}

const ELEMENTS: readonly ElementName[] = [
  'camelback hill',
  'double dip',
  'speed valley',
  'sweeping curve',
  'tight curve',
  'S-bend',
  'helix',
];

/** Builds one stretch of elements after a lift. Returns false when it runs out of energy. */
function buildElements(b: Builder, target: number, lastCrest: number) {
  const start = b.length;
  let crest = b.h;
  let first = true;
  while (first || b.length - start < target) {
    const name: ElementName = first ? 'first drop' : b.pick(ELEMENTS);
    first = false;
    const side = b.random() < 0.5 ? -1 : 1;
    const elementStart = b.length;
    const valley = Math.max(COURSE.ground, b.h - b.between(3, 7));
    let curved = true;
    let climbFactor = COURSE.easeLength;
    switch (name) {
      case 'first drop':
        curved = false;
        b.heightTo(COURSE.ground + b.between(0, 1.5));
        b.move(b.between(9, 18), b.h);
        break;
      case 'camelback hill':
        curved = false;
        climbFactor = 3;
        b.heightTo(valley);
        break;
      case 'double dip': {
        curved = false;
        b.heightTo((b.h + valley) / 2);
        b.move(b.between(6, 12), b.h);
        b.heightTo(valley);
        break;
      }
      case 'speed valley':
        curved = false;
        b.heightTo(COURSE.ground);
        b.move(b.between(30, 60), b.h);
        break;
      case 'sweeping curve': {
        b.heightTo(valley);
        const radius = b.between(45, 70);
        const length = radius * b.between(1.7, 3.1);
        b.move(length, b.h, 'track', bendProfile(side / radius, length));
        break;
      }
      case 'tight curve': {
        b.heightTo(COURSE.ground);
        const radius = b.between(18, 25);
        const length = radius * b.between(1.6, 2.8) + 30;
        b.move(length, b.h, 'track', bendProfile(side / radius, length));
        break;
      }
      case 'S-bend': {
        b.heightTo(valley);
        const radius = b.between(28, 40);
        const length = radius * b.between(1.1, 1.6) + 20;
        b.move(length, b.h, 'track', bendProfile(side / radius, length));
        b.move(length, b.h, 'track', bendProfile(-side / radius, length));
        break;
      }
      case 'helix': {
        const radius = b.between(22, 30);
        const length = radius * b.between(5.2, 7.3) + 30;
        b.move(length, COURSE.ground, 'track', bendProfile(side / radius, length));
        break;
      }
    }
    const next = b.nextCrest(crest, climbFactor);
    const enough = next >= Math.max(b.h + 3, lastCrest);
    if (enough) {
      b.heightTo(next, climbFactor);
      crest = next;
    }
    b.elements.push({
      name,
      direction: curved ? (side < 0 ? 'left' : 'right') : null,
      start: elementStart,
      end: b.length,
    });
    if (!enough) break;
  }
}

export function buildDraft(seed: number, random: () => number): Course {
  const b = new Builder(random, COURSE.stationHeight);
  b.part('station', () => b.move(COURSE.stationLength, b.h, 'station'));
  const dispatchEnd = b.length;
  b.part('lift 1', () => b.heightTo(COURSE.lift1Top + b.between(-1.5, 1.5), 3, 'lift'));
  const fixed = 420;
  const total = b.between(COURSE.minLength + 100, COURSE.maxLength - 200);
  const first = (total - fixed) * b.between(0.5, 0.58);
  b.part('elements 1', () => {
    buildElements(b, first, COURSE.lastCrest[0]);
    b.heightTo(COURSE.lift2Base);
  });
  b.part('lift 2', () => b.heightTo(COURSE.lift2Top + b.between(-1.5, 1.5), 3, 'lift'));
  const stormFull = b.length;
  b.part('elements 2', () => {
    buildElements(b, total - fixed - first, COURSE.lastCrest[1]);
    b.heightTo(COURSE.stationHeight);
  });
  b.part('brake run', () => b.move(COURSE.brakeRun, b.h, 'brake-run'));
  const platformStart = b.length;
  b.part('platform', () => b.move(COURSE.platform, b.h, 'station'));

  return courseFromSegments(b.segments, {
    seed,
    parts: b.parts,
    elements: b.elements,
    stormFull,
    dispatchEnd,
    platformStart,
    stopMarker: b.length - COURSE.markerToBuffers,
  });
}

/**
 * Builds the course for `seed`. The same seed always gives the same course.
 * A draft that comes out too short or too long, or that the autopilot can't
 * finish, is thrown away for the next draft from the same seed.
 */
export function createCourse(seed: number): Course {
  const random = seededRandom(seed);
  let fallback: Course | null = null;
  for (let draft = 0; draft < 40; draft++) {
    const course = buildDraft(seed, random);
    if (course.length < COURSE.minLength || course.length > COURSE.maxLength) continue;
    fallback ??= course;
    if (driveRide(course, autopilot).ending === 'complete') return course;
  }
  if (fallback) return fallback;
  throw new Error(`No course fits seed ${seed}`);
}
