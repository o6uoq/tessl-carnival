/** The autopilot: drives the demo ride, and the balance tests. */
import {
  PARAMS,
  createRide,
  lateralG,
  step,
  verticalG,
  type Input,
  type RideState,
} from './physics';
import { curveAt, heightAt, segmentAt, smoothSlopeAt, verticalCurveAt, type Course } from './track';

export const AUTOPILOT = {
  /** How far ahead it looks, m. */
  lookAhead: 40,
  /** It brakes when a predicted g-force passes this share of its limit. */
  caution: 0.85,
  /** The deceleration it plans for when stopping at the marker, m/s². */
  stopping: 1.2,
  /** Curves gentler than this don't need a lean, 1/m. */
  leanCurve: 0.003,
};

/** Speed² at `ahead` metres on, from energy, with a rough allowance for losses. */
function predictedSpeed2(course: Course, s: number, v: number, ahead: number): number {
  const { g, rollingResistance, drag } = PARAMS;
  const drop = heightAt(course, s) - heightAt(course, s + ahead);
  const losses = 2 * ahead * (rollingResistance * g + drag * v * v);
  return v * v + 2 * g * drop - losses;
}

/** Would `v2` at `at` pass a g-force limit, with a margin? */
function tooFast(course: Course, at: number, v2: number): boolean {
  const v = Math.sqrt(v2);
  const curve = curveAt(course, at);
  const lean = Math.sign(curve);
  const lateral = Math.abs(lateralG(v, curve, lean));
  if (lateral > AUTOPILOT.caution * PARAMS.lateralLimit) return true;
  const vertical = verticalG(smoothSlopeAt(course, at), v, verticalCurveAt(course, at));
  // The vertical limit is how far g may fall below 1 before the wheels lift.
  const fallLimit = 1 - PARAMS.verticalLimit;
  return 1 - vertical > AUTOPILOT.caution * fallLimit;
}

/** The input for the next step: lean into curves, brake for the limits and the stop marker. */
export function autopilot(state: RideState): Input {
  const { course, s, v } = state;
  const curve = curveAt(course, s + 3);
  const lean = Math.abs(curve) > AUTOPILOT.leanCurve ? (Math.sign(curve) as -1 | 1) : 0;

  if (s < course.dispatchEnd || segmentAt(course, s).kind === 'lift') {
    return { brake: false, lean };
  }

  const toMarker = course.stopMarker - s;
  if (toMarker < 200) {
    const target = Math.sqrt(2 * AUTOPILOT.stopping * Math.max(toMarker, 0));
    if (v > target) return { brake: true, lean };
  }

  for (let ahead = 0; ahead <= AUTOPILOT.lookAhead; ahead += 1.5) {
    const v2 = predictedSpeed2(course, s, v, ahead);
    if (v2 <= 0) break;
    if (tooFast(course, s + ahead, v2)) return { brake: true, lean };
  }
  return { brake: false, lean };
}

/** Rides a whole course with `driver` choosing every input, and returns the ended ride. */
export function driveRide(
  course: Course,
  driver: (state: RideState) => Input,
  maxSeconds = 600,
): RideState {
  const state = createRide(course);
  const dt = PARAMS.subStep;
  while (!state.ending && state.time < maxSeconds) step(state, driver(state), dt);
  return state;
}
