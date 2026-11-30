# The Brakeman

Ride a 1920s wooden roller coaster at night, in a storm. Coasters of that time
had no computers and no upstop wheels, so a brakeman rode the train. You are
that brakeman, with one brake lever between the train and the rails.

## How to play

- The view is first person, from the front car. Every ride is a new course:
  the station, a chain lift, gravity only, a second lift, more track, a brake
  run and the station again.
- **Hold Space or ↓** (or hold the mouse down on the canvas) to brake.
- **Hold ← or →** to lean into a curve.
- **M** mutes and unmutes the sound. Sound starts on your first key press or
  click, and the game plays without it if the browser has no Web Audio.
- There is no accelerator. After the lift, speed comes only from height.
- Before your first input, the booth shows a demo ride driven by the
  autopilot. Press Space, Enter or click to ride yourself. A demo ride never
  records a score.
- On the end screen, Space, Enter or a click starts a new ride on a new
  course, after a one second pause so a held brake doesn't.

A ride ends in one of five ways:

| Ending                | Rule                                                                          |
| --------------------- | ----------------------------------------------------------------------------- |
| Derailed              | Felt lateral g above 1.6 for more than 0.4 s in a row: too fast in a curve    |
| Wheels left the rails | Vertical g below −0.25 for more than 0.3 s in a row: too fast over a crest    |
| Stalled               | Off the lifts and outside the stations, under 0.5 m/s for 2 s: too much brake |
| Crashed               | Reaching the buffers faster than 2 m/s                                        |
| Ride complete         | Under 0.3 m/s on the final station platform                                   |

Each timer starts again when the value comes back inside its limit, so one
spike never ends a ride. After an ending, nothing changes.

The storm grows through the ride, from nothing at the first station to full
strength at the top of lift 2. Wet rails weaken the brake, rain cuts how far
you can see from 300 m to 120 m, and lightning lights the track ahead for a
moment, with thunder after it. There is at most one flash every 3 seconds,
and each fades over 0.6 s.

When the browser asks for reduced motion (`prefers-reduced-motion`), the view
has no shake, no roll and no lightning flashes.

## Physics

SI units throughout. All the constants are in `PARAMS` in `physics.ts`, which
`step` takes, so tests can switch losses off.

**Track.** A course is a list of segments, each 3 m of track, with a `height`
(m), a horizontal `curve` κ (1/m, positive to the right) and a `kind`:
`station`, `lift`, `track` or `brake-run`. A segment's slope θ comes from its
height change: sin θ = Δh / 3 m. The vertical curvature κv is the change of θ
along the track: positive in a valley, negative over a crest. For the
g-forces, θ, κ and κv are eased between segment centres so they never jump.

**Train.** A point on the track at `s` (m) with speed `v` (m/s), never
negative:

```txt
a = −g·sin θ − Crr·g·cos θ − k·v² − brake
```

`step` integrates it in its energy form (the train pays exactly g·Δh for the
height it gains), in fixed sub-steps of 1/120 s, so a slow frame gives the same
ride as many fast ones. A train that cannot climb stops where it is; it never
rolls back.

- `brake` = 5 m/s² × grip × fade, only while the brake is held and v > 0.
- Grip is 1 on dry rails and falls to 0.6 at full storm.
- Brake heat goes from 0 to 1. It rises by brake·v / 300 per second and cools
  by 0.1 per second. Fade is 1 up to heat 0.7, then falls in a straight line
  to 0.3 at heat 1.
- On a lift, the chain keeps the train at 4 m/s or more. In the first station,
  the tyres keep it at 2 m/s or more, so it always reaches the lift.

**G-forces.**

- Lateral: v²·κ / g. Leaning into the curve takes 0.3 g off what you feel;
  leaning the wrong way adds 0.3 g.
- Vertical: cos θ + v²·κv / g. It is 1 on level track, more in a valley, less
  over a crest, and below 0 when the train is lifting off.

**Final constants.**

| Constant         | Value        | Note                                   |
| ---------------- | ------------ | -------------------------------------- |
| g                | 9.81 m/s²    |                                        |
| Crr              | 0.01         | The issue started at 0.015             |
| k                | 0.0004 per m | The issue started at 0.0008            |
| Brake            | 5 m/s²       |                                        |
| Wet grip         | 0.6          |                                        |
| Heat capacity    | 300 m²/s³    | Heat rises by brake·v / 300 per second |
| Cooling          | 0.1 per s    |                                        |
| Fade             | 0.7 → 0.3    | From heat 0.7 to heat 1                |
| Chain speed      | 4 m/s        |                                        |
| Station dispatch | 2 m/s        |                                        |
| Lean             | 0.3 g        |                                        |
| Sub-step         | 1/120 s      |                                        |

Rolling resistance and drag are lower than the issue's starting values: with
them, a course long enough to be 1,800 m had no energy left for its crests.

## The course

`createCourse(seed)` builds a course from a seeded random function
(`random.ts`). The same seed always gives the same course.

- A 30 m station, then lift 1 to about 32 m, elements, lift 2 from 3 m to about
  24 m, elements, a straight and level 60 m brake run, then a 42 m station
  platform (14 segments) with the stop marker 10 m before the buffers.
- Each stretch of elements starts with a first drop. The seed picks the rest:
  camelback hill, double dip, speed valley, sweeping curve, tight curve, S-bend
  and helix, to the left or right.
- Heights ease with smootherstep, and curves ease in and out, so the slope and
  curvature never jump. No height change bends tighter than 0.06 1/m.
- The generator keeps an estimate of the train's energy, with losses and the
  speed the autopilot allows in each curve and over each crest, and makes every
  crest lower than the one before it, with about 2.5 m of height in hand.
- The course is 1,800 to 2,600 m long. A draft that comes out too short or too
  long, or that the autopilot can't finish, is thrown away for the next draft
  from the same seed.

**Autopilot.** `autopilot(state)` returns the input for the next step. It looks
40 m ahead, predicts the speed there from height (less a rough allowance for
losses), and brakes when the g-force it predicts passes 85% of a limit: 1.36 g
lateral after leaning, or vertical g more than 85% of the way from 1 down to
−0.25. It leans into every curve, and on the way in it follows a 1.2 m/s²
stopping curve to the stop marker. The demo ride and the balance tests use it.

## Scoring

| Points            | Rule                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Distance          | 1 per metre                                                                                                                           |
| Airtime           | 60 per second while vertical g is between −0.25 and 0.25, off the lift                                                                |
| On the edge       | 40 per second while felt lateral g is between 1.1 and 1.6                                                                             |
| Thrill multiplier | Starts at x1, rises by 0.25 for each second without the brake, up to x5. Braking resets it to x1. It multiplies the three rows above. |
| Station stop      | Up to 1,500: all of it within 2 m of the stop marker, falling in a straight line to 0 at 20 m. Only when the ride completes.          |

The score is always a whole number, 0 or more. It is saved to the carnival's
score board once per ride, at any ending, and never for a demo ride.

## What you see and hear

The view is plain 2D canvas drawn as pseudo-3D: about the next 300 m of track
(at most 100 segments a frame), drawn far to near, with sleepers, two rails,
trestle posts, and a handrail on each side with a light bulb every 6 m. The
camera pitches with the slope and rolls with the curve and your lean, up to 8
degrees. The carnival lies far below on the horizon, with a Ferris wheel. Rain
streaks grow longer with speed. The view shakes more with speed and g-force,
and a dark vignette closes in as a g-force nears its limit. Sparks fly while
braking. The brake lever moves when you brake and glows as the brake heats up.

The display shows the speed in km/h, a lateral and a vertical g gauge with
their danger zones in red, the brake heat with the fade point marked, the
thrill multiplier, the score, and a side view of the whole course with a dot
for the train. The end screen names the ending and shows where the points came
from. After any ending but a complete ride the view tilts, then fades out. Every colour comes from the carnival's theme.

Every sound is synthesised with the Web Audio API: wheel rumble and wind that
rise with speed, the chain's clack on a lift, a brake squeal that is louder at
speed, thunder after each flash, and a heartbeat when a g-force is near its
limit, faster the nearer it gets.

## Files

- `game.ts`: the `brakeman` entry, the default export the midway finds. Its
  `start` runs the loop, the keys, the pointer, the demo ride and the score.
  Also `inputFrom`, which turns held keys into an input.
- `game.test.ts`: tests for the entry and the controls.
- `track.ts`: the course's shape (`Segment`, `Course`) and how to read it at
  any position: height, slope, curve, vertical curve and storm.
- `physics.ts`: `PARAMS`, `createRide`, `step`, the g-forces, the brake, the
  endings and `rideScore`.
- `physics.test.ts`: energy, lift, brake, g-force, ending and fixed-step tests.
- `course.ts`: `createCourse(seed)`, the elements and the energy estimate.
- `course.test.ts`: the same seed, the length, the order, falling crests and
  smoothness, for seeds 1 to 20.
- `autopilot.ts`: `autopilot(state)`, and `driveRide`, which rides a whole
  course with any driver.
- `autopilot.test.ts`: the balance tests for seeds 1 to 20, and the
  autopilot's leaning, braking and stopping.
- `scoring.ts`: the scoring table, the multiplier and the station bonus.
- `scoring.test.ts`: tests for every row of the scoring table.
- `camera.ts`: `project(point, camera)`, and the track's centre line in the
  world.
- `camera.test.ts`: projection and track-shape tests.
- `weather.ts`: when lightning flashes and thunder follows.
- `weather.test.ts`: the 3 second gap, the fade and the thunder.
- `random.ts`: the seeded random function.
- `render.ts`: drawing the view, the display and the end screen.
- `audio.ts`: the synthesised sound.
