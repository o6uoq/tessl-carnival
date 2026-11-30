/** The score: points for distance, airtime and riding on the edge, times the thrill multiplier. */

export const SCORING = {
  pointsPerMetre: 1,
  airtimePerSecond: 60,
  /** Vertical g counts as airtime between these. */
  airtimeG: [-0.25, 0.25],
  edgePerSecond: 40,
  /** Felt lateral g counts as on the edge between these. */
  edgeG: [1.1, 1.6],
  multiplierStart: 1,
  multiplierRise: 0.25,
  multiplierMax: 5,
  stationBonus: 1500,
  /** Full bonus within this distance of the stop marker, in metres. */
  stationFull: 2,
  /** No bonus at this distance or further. */
  stationNone: 20,
} as const;

export interface ScoreState {
  distance: number;
  airtime: number;
  edge: number;
  multiplier: number;
}

export interface ScoreSample {
  /** Metres travelled in this step. */
  distance: number;
  braking: boolean;
  onLift: boolean;
  verticalG: number;
  /** Lateral g the rider feels, after the lean. */
  lateralG: number;
}

export function createScore(): ScoreState {
  return { distance: 0, airtime: 0, edge: 0, multiplier: SCORING.multiplierStart };
}

/** Adds the points for `dt` seconds of riding. */
export function scoreStep(score: ScoreState, sample: ScoreSample, dt: number): void {
  if (sample.braking) {
    score.multiplier = SCORING.multiplierStart;
  } else {
    score.multiplier = Math.min(
      score.multiplier + SCORING.multiplierRise * dt,
      SCORING.multiplierMax,
    );
  }
  const m = score.multiplier;
  score.distance += sample.distance * SCORING.pointsPerMetre * m;
  const [airLow, airHigh] = SCORING.airtimeG;
  if (!sample.onLift && sample.verticalG >= airLow && sample.verticalG <= airHigh) {
    score.airtime += SCORING.airtimePerSecond * dt * m;
  }
  const [edgeLow, edgeHigh] = SCORING.edgeG;
  const felt = Math.abs(sample.lateralG);
  if (felt >= edgeLow && felt <= edgeHigh) {
    score.edge += SCORING.edgePerSecond * dt * m;
  }
}

/** The station stop bonus for stopping `distance` metres from the stop marker. */
export function stationBonus(distance: number): number {
  const d = Math.abs(distance);
  if (d <= SCORING.stationFull) return SCORING.stationBonus;
  if (d >= SCORING.stationNone) return 0;
  const t = (d - SCORING.stationFull) / (SCORING.stationNone - SCORING.stationFull);
  return Math.round(SCORING.stationBonus * (1 - t));
}

export interface ScoreBreakdown {
  distance: number;
  airtime: number;
  edge: number;
  station: number;
  total: number;
}

/**
 * The final score. The station bonus only counts when the ride completed;
 * `stopDistance` is how far from the stop marker the train stopped.
 */
export function scoreBreakdown(
  score: ScoreState,
  completed: boolean,
  stopDistance: number,
): ScoreBreakdown {
  const whole = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0);
  const distance = whole(score.distance);
  const airtime = whole(score.airtime);
  const edge = whole(score.edge);
  const station = completed ? stationBonus(stopDistance) : 0;
  return { distance, airtime, edge, station, total: distance + airtime + edge + station };
}
