/** The shape of a course, and how to read it at any position `s` along the track. */

export const SEGMENT_LENGTH = 3;

export type SegmentKind = 'station' | 'lift' | 'track' | 'brake-run';

export interface Segment {
  /** Height of the track at the start of the segment, in metres. */
  height: number;
  /** Horizontal curvature κ in 1/m, positive to the right. */
  curve: number;
  kind: SegmentKind;
}

export type ElementName =
  | 'first drop'
  | 'camelback hill'
  | 'double dip'
  | 'speed valley'
  | 'sweeping curve'
  | 'tight curve'
  | 'S-bend'
  | 'helix';

export interface CourseElement {
  name: ElementName;
  direction: 'left' | 'right' | null;
  start: number;
  end: number;
}

export type PartName =
  'station' | 'lift 1' | 'elements 1' | 'lift 2' | 'elements 2' | 'brake run' | 'platform';

export interface CoursePart {
  name: PartName;
  start: number;
  end: number;
}

export interface Course {
  seed: number;
  segments: Segment[];
  /** Slope angle θ of each segment, from its height change. */
  slopes: number[];
  /** Total length in metres. The buffers are at the end. */
  length: number;
  parts: CoursePart[];
  elements: CourseElement[];
  /** Where the storm reaches full strength: the top of lift 2. */
  stormFull: number;
  /** Where the first lift starts. Before it, the station's tyres dispatch the train. */
  dispatchEnd: number;
  platformStart: number;
  stopMarker: number;
}

export function segmentIndex(course: Course, s: number): number {
  const i = Math.floor(s / SEGMENT_LENGTH);
  return Math.min(Math.max(i, 0), course.segments.length - 1);
}

export function segmentAt(course: Course, s: number): Segment {
  return course.segments[segmentIndex(course, s)];
}

function nodeHeight(course: Course, i: number): number {
  const { segments } = course;
  if (i <= 0) return segments[0].height;
  if (i >= segments.length) return segments[segments.length - 1].height;
  return segments[i].height;
}

/** Height of the track at `s`, in metres. */
export function heightAt(course: Course, s: number): number {
  const clamped = Math.min(Math.max(s, 0), course.length);
  const i = Math.min(Math.floor(clamped / SEGMENT_LENGTH), course.segments.length - 1);
  const t = clamped / SEGMENT_LENGTH - i;
  return nodeHeight(course, i) + (nodeHeight(course, i + 1) - nodeHeight(course, i)) * t;
}

/** The slope angle θ the train rolls on: the segment's own, so energy adds up exactly. */
export function slopeAt(course: Course, s: number): number {
  return course.slopes[segmentIndex(course, s)];
}

/** Reads a per-segment value, eased linearly between segment centres. */
function between(course: Course, s: number, value: (i: number) => number): number {
  const n = course.segments.length;
  const x = s / SEGMENT_LENGTH - 0.5;
  const i = Math.floor(x);
  const t = x - i;
  const a = value(Math.min(Math.max(i, 0), n - 1));
  const b = value(Math.min(Math.max(i + 1, 0), n - 1));
  return a + (b - a) * t;
}

/** The slope eased between segments, for the g-forces and the camera. */
export function smoothSlopeAt(course: Course, s: number): number {
  return between(course, s, (i) => course.slopes[i]);
}

/** Horizontal curvature κ at `s`, in 1/m, positive to the right. */
export function curveAt(course: Course, s: number): number {
  return between(course, s, (i) => course.segments[i].curve);
}

/** Vertical curvature κv at `s`: how fast θ changes, positive in a valley, negative over a crest. */
export function verticalCurveAt(course: Course, s: number): number {
  const n = course.segments.length;
  return between(course, s, (i) => {
    const before = course.slopes[Math.max(i - 1, 0)];
    const after = course.slopes[Math.min(i + 1, n - 1)];
    return (after - before) / (2 * SEGMENT_LENGTH);
  });
}

/** The storm's strength at `s`: 0 at the first station, 1 from the top of lift 2. */
export function stormAt(course: Course, s: number): number {
  return Math.min(Math.max(s / course.stormFull, 0), 1);
}

/** Slope angles from heights: each segment is 3 m of track, so sin θ = Δh / 3. */
export function slopesOf(segments: readonly Segment[]): number[] {
  return segments.map((segment, i) => {
    const next = segments[i + 1]?.height ?? segment.height;
    const sin = (next - segment.height) / SEGMENT_LENGTH;
    return Math.asin(Math.min(Math.max(sin, -1), 1));
  });
}

/** A course from its segments, with plain defaults for everything else. */
export function courseFromSegments(
  segments: Segment[],
  extra: Partial<Omit<Course, 'segments' | 'slopes' | 'length'>> = {},
): Course {
  const length = segments.length * SEGMENT_LENGTH;
  return {
    seed: 0,
    parts: [],
    elements: [],
    stormFull: length,
    dispatchEnd: 0,
    platformStart: length,
    stopMarker: length - 10,
    ...extra,
    segments,
    slopes: slopesOf(segments),
    length,
  };
}
