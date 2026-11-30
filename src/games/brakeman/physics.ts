/** The train's physics, in SI units. Plain functions: no canvas, DOM or sound. */
import { createScore, scoreBreakdown, scoreStep, type ScoreState } from './scoring';
import {
  curveAt,
  heightAt,
  segmentAt,
  slopeAt,
  smoothSlopeAt,
  stormAt,
  verticalCurveAt,
  type Course,
} from './track';

export const PARAMS = {
  /** Gravity, m/s². */
  g: 9.81,
  /** Rolling resistance coefficient Crr. */
  rollingResistance: 0.01,
  /** Air drag k, per metre: the drag deceleration is k·v². */
  drag: 0.0004,
  /** Brake deceleration on dry rails with a cold brake, m/s². */
  brake: 5,
  /** Brake grip at full storm (1 when dry). */
  wetGrip: 0.6,
  /** Heat rises by brake·v / heatCapacity per second. */
  heatCapacity: 300,
  /** Heat falls by this much per second. */
  coolRate: 0.1,
  /** Fade starts at this heat… */
  fadeStart: 0.7,
  /** …and falls in a straight line to this at heat 1. */
  fadeMin: 0.3,
  /** The chain keeps the train at this speed or more on a lift, m/s. */
  liftSpeed: 4,
  /** The first station's tyres keep the train at this speed or more, m/s. */
  dispatchSpeed: 2,
  /** Leaning into a curve takes this much off the felt lateral g. */
  leanG: 0.3,
  lateralLimit: 1.6,
  lateralGrace: 0.4,
  verticalLimit: -0.25,
  verticalGrace: 0.3,
  stallSpeed: 0.5,
  stallGrace: 2,
  crashSpeed: 2,
  stopSpeed: 0.3,
  /** Fixed physics step, seconds. */
  subStep: 1 / 120,
};

export type Params = typeof PARAMS;

export interface Input {
  brake: boolean;
  /** -1 leans left, 1 leans right. */
  lean: -1 | 0 | 1;
}

export type Ending = 'derailed' | 'airborne' | 'stalled' | 'crashed' | 'complete';

export const ENDING_NAMES: Record<Ending, string> = {
  derailed: 'Derailed',
  airborne: 'Wheels left the rails',
  stalled: 'Stalled',
  crashed: 'Crashed',
  complete: 'Ride complete',
};

export interface RideState {
  course: Course;
  /** Position along the track, m. */
  s: number;
  /** Speed, m/s. Never negative. */
  v: number;
  time: number;
  /** Brake heat, 0 to 1. */
  heat: number;
  braking: boolean;
  lean: -1 | 0 | 1;
  /** Lateral g the rider feels, after the lean. Positive pushes to the left in a right curve. */
  lateralG: number;
  verticalG: number;
  storm: number;
  timers: { lateral: number; vertical: number; stall: number };
  ending: Ending | null;
  score: ScoreState;
  /** Time handed to `step` that is not yet a whole sub-step. */
  pending: number;
}

export function createRide(course: Course, s = 3): RideState {
  return {
    course,
    s,
    v: 0,
    time: 0,
    heat: 0,
    braking: false,
    lean: 0,
    lateralG: 0,
    verticalG: 1,
    storm: stormAt(course, s),
    timers: { lateral: 0, vertical: 0, stall: 0 },
    ending: null,
    score: createScore(),
    pending: 0,
  };
}

/** Brake grip: 1 on dry rails, falling to `wetGrip` at full storm. */
export function brakeGrip(storm: number, params: Params = PARAMS): number {
  return 1 - (1 - params.wetGrip) * Math.min(Math.max(storm, 0), 1);
}

/** Brake fade: 1 below `fadeStart`, then a straight line to `fadeMin` at heat 1. */
export function brakeFade(heat: number, params: Params = PARAMS): number {
  if (heat <= params.fadeStart) return 1;
  const t = Math.min((heat - params.fadeStart) / (1 - params.fadeStart), 1);
  return 1 - (1 - params.fadeMin) * t;
}

/** Lateral g the rider feels: v²·κ / g, less `leanG` leaning into the curve, more leaning out. */
export function lateralG(v: number, curve: number, lean: number, params: Params = PARAMS): number {
  return (v * v * curve) / params.g - params.leanG * lean;
}

/** Vertical g: cos θ + v²·κv / g. 1 on level track. */
export function verticalG(
  slope: number,
  v: number,
  verticalCurve: number,
  params: Params = PARAMS,
): number {
  return Math.cos(slope) + (v * v * verticalCurve) / params.g;
}

/** The brake's deceleration right now, m/s². */
export function brakeDecel(state: RideState, params: Params = PARAMS): number {
  if (!state.braking || state.v <= 0) return 0;
  return params.brake * brakeGrip(state.storm, params) * brakeFade(state.heat, params);
}

/** a = −g·sin θ − Crr·g·cos θ − k·v² − brake */
export function acceleration(state: RideState, params: Params = PARAMS): number {
  const theta = slopeAt(state.course, state.s);
  const { g } = params;
  return (
    -g * Math.sin(theta) -
    params.rollingResistance * g * Math.cos(theta) -
    params.drag * state.v * state.v -
    brakeDecel(state, params)
  );
}

/** Where the train stands against the stop marker, in metres (positive is past it). */
export function stopDistance(state: RideState): number {
  return state.s - state.course.stopMarker;
}

function subStep(state: RideState, input: Input, dt: number, params: Params) {
  const { course } = state;
  state.braking = input.brake;
  state.lean = input.lean;
  state.storm = stormAt(course, state.s);

  // Integrate a = −g·sin θ − Crr·g·cos θ − k·v² − brake in its energy form: the
  // height the train gains costs exactly g·Δh, so energy adds up over any hill.
  const brake = brakeDecel(state, params);
  const a = acceleration(state, params);
  const theta = slopeAt(course, state.s);
  const losses =
    params.rollingResistance * params.g * Math.cos(theta) + params.drag * state.v ** 2 + brake;
  // A train that would stop within this step stops where it is.
  let ds = Math.max(0, state.v * dt + 0.5 * a * dt * dt);
  const rise = heightAt(course, state.s + ds) - heightAt(course, state.s);
  const v2 = state.v ** 2 - 2 * params.g * rise - 2 * losses * ds;
  let v = ds > 0 && v2 > 0 ? Math.sqrt(v2) : 0;
  if (v === 0) ds = 0;
  const kind = segmentAt(course, state.s).kind;
  const onLift = kind === 'lift';
  if (onLift) v = Math.max(v, params.liftSpeed);
  if (state.s < course.dispatchEnd) v = Math.max(v, params.dispatchSpeed);
  state.v = v;
  state.s += ds;
  state.time += dt;

  state.heat = Math.min(
    Math.max(state.heat + ((brake * v) / params.heatCapacity - params.coolRate) * dt, 0),
    1,
  );

  state.lateralG = lateralG(v, curveAt(course, state.s), input.lean, params);
  state.verticalG = verticalG(
    smoothSlopeAt(course, state.s),
    v,
    verticalCurveAt(course, state.s),
    params,
  );

  scoreStep(
    state.score,
    {
      distance: ds,
      braking: brake > 0,
      onLift,
      verticalG: state.verticalG,
      lateralG: state.lateralG,
    },
    dt,
  );

  if (state.s >= course.length) {
    state.s = course.length;
    state.ending = v > params.crashSpeed ? 'crashed' : 'complete';
    state.v = 0;
    return;
  }
  const inStation = segmentAt(course, state.s).kind === 'station';
  if (state.s >= course.platformStart && v < params.stopSpeed) {
    state.ending = 'complete';
    return;
  }

  const timers = state.timers;
  timers.lateral = Math.abs(state.lateralG) > params.lateralLimit ? timers.lateral + dt : 0;
  timers.vertical = state.verticalG < params.verticalLimit ? timers.vertical + dt : 0;
  const stalling = !onLift && !inStation && v < params.stallSpeed;
  timers.stall = stalling ? timers.stall + dt : 0;
  if (timers.lateral > params.lateralGrace) state.ending = 'derailed';
  else if (timers.vertical > params.verticalGrace) state.ending = 'airborne';
  else if (timers.stall >= params.stallGrace) state.ending = 'stalled';
}

/**
 * Advances the ride by `dt` seconds in fixed sub-steps, so a slow frame gives
 * the same ride as many fast ones. After an ending, it changes nothing.
 */
export function step(state: RideState, input: Input, dt: number, params: Params = PARAMS): void {
  if (state.ending) return;
  state.pending += dt;
  const h = params.subStep;
  while (state.pending >= h - 1e-9 && !state.ending) {
    state.pending -= h;
    subStep(state, input, h, params);
  }
  if (state.ending) state.pending = 0;
}

/** The ride's score so far, or its final score once it has ended. */
export function rideScore(state: RideState) {
  return scoreBreakdown(state.score, state.ending === 'complete', stopDistance(state));
}

/** Total mechanical energy per kilogram: v²/2 + g·h. */
export function energy(state: RideState, params: Params = PARAMS): number {
  return (state.v * state.v) / 2 + params.g * heightAt(state.course, state.s);
}
