/** The storm's lightning and thunder. Plain functions: no canvas or sound. */

export const WEATHER = {
  /** Never two flashes closer than this, s. */
  minGap: 3,
  /** Each flash fades out over this long, s. */
  fade: 0.6,
  /** Chance of a flash per second at full storm, once the gap has passed. */
  rate: 0.3,
  /** Storm below this has no lightning. */
  minStorm: 0.25,
  /** Thunder follows a flash after this many seconds. */
  thunderDelay: [0.5, 2] as const,
};

export interface Weather {
  /** Seconds since the last flash. */
  sinceFlash: number;
  /** Seconds until thunder, or null when none is coming. */
  thunderIn: number | null;
}

export function createWeather(): Weather {
  return { sinceFlash: Infinity, thunderIn: null };
}

/** How bright the lightning is now, 0 to 1. */
export function flashLevel(weather: Weather): number {
  return Math.max(0, 1 - weather.sinceFlash / WEATHER.fade);
}

/** Advances the weather. Returns true when thunder should sound now. */
export function stepWeather(
  weather: Weather,
  storm: number,
  dt: number,
  random: () => number = Math.random,
): boolean {
  weather.sinceFlash += dt;
  let thunder = false;
  if (weather.thunderIn !== null) {
    weather.thunderIn -= dt;
    if (weather.thunderIn <= 0) {
      weather.thunderIn = null;
      thunder = true;
    }
  }
  const strength = (storm - WEATHER.minStorm) / (1 - WEATHER.minStorm);
  if (strength > 0 && weather.sinceFlash >= WEATHER.minGap) {
    if (random() < WEATHER.rate * strength * dt) {
      weather.sinceFlash = 0;
      const [low, high] = WEATHER.thunderDelay;
      weather.thunderIn = low + (high - low) * random();
    }
  }
  return thunder;
}
