import { recordScore, theme, type CarnivalGame } from '../../carnival';
import { createSound, type Sound } from './audio';
import { autopilot } from './autopilot';
import { trackNodes, type TrackNode } from './camera';
import { createCourse } from './course';
import { createRide, rideScore, step, type Input, type RideState } from './physics';
import { danger, draw } from './render';
import { segmentAt } from './track';
import { createWeather, flashLevel, stepWeather, type Weather } from './weather';

export { autopilot } from './autopilot';
export { createCourse } from './course';
export { PARAMS, createRide, step } from './physics';
export { project } from './camera';

const { width: WIDTH, height: HEIGHT } = theme.canvas;

/** Keys the game uses, which must not scroll the page. */
const GAME_KEYS = new Set(['Space', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp']);
const BRAKE_KEYS = new Set(['Space', 'ArrowDown']);
const GO_KEYS = new Set(['Space', 'Enter']);
/** Seconds after an ending before a key starts a new ride, so a held brake doesn't. */
const END_PAUSE = 1;
/** Seconds a finished demo ride stays on screen before the next one. */
const DEMO_PAUSE = 4;

/** The player's input from what they are holding. */
export function inputFrom(held: ReadonlySet<string>, pointer: boolean): Input {
  const brake = pointer || [...BRAKE_KEYS].some((key) => held.has(key));
  const lean = (held.has('ArrowRight') ? 1 : 0) - (held.has('ArrowLeft') ? 1 : 0);
  return { brake, lean: lean as Input['lean'] };
}

export const brakeman: CarnivalGame = {
  id: 'brakeman',
  name: 'The Brakeman',
  description:
    'Ride a 1920s wooden coaster through a storm with one brake lever. Too little and you fly off; too much and you stall.',

  start(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let demo = true;
    let ride: RideState;
    let nodes: TrackNode[];
    let weather: Weather;
    let ended = 0;
    let recorded = false;
    const newRide = () => {
      const course = createCourse(Math.floor(Math.random() * 1_000_000_000));
      ride = createRide(course);
      nodes = trackNodes(course);
      weather = createWeather();
      ended = 0;
      recorded = false;
    };
    newRide();

    let sound: Sound | undefined;
    let soundTried = false;
    let muted = false;
    const startSound = () => {
      if (soundTried) return;
      soundTried = true;
      sound = createSound();
      if (sound && muted) sound.toggleMute();
    };

    const held = new Set<string>();
    let pointer = false;

    /** Space, Enter or a click: leaves the demo, or starts a new ride after an ending. */
    const go = () => {
      if (demo) {
        demo = false;
        newRide();
      } else if (ride.ending && ended >= END_PAUSE) {
        newRide();
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (GAME_KEYS.has(event.code)) event.preventDefault();
      if (event.code === 'KeyM') {
        if (soundTried && sound) muted = sound.toggleMute();
        else muted = !muted;
        startSound();
        return;
      }
      startSound();
      held.add(event.code);
      if (GO_KEYS.has(event.code) && !event.repeat) go();
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (GAME_KEYS.has(event.code)) event.preventDefault();
      held.delete(event.code);
    };
    const onPointerDown = (event: PointerEvent) => {
      event.preventDefault();
      startSound();
      pointer = true;
      go();
    };
    const onPointerUp = () => {
      pointer = false;
    };
    const onBlur = () => {
      held.clear();
      pointer = false;
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('pointerdown', onPointerDown);

    let frame = 0;
    let last = performance.now();
    let clock = 0;
    const loop = (time: number) => {
      // Cap the step so a background tab doesn't teleport the train.
      const dt = Math.min((time - last) / 1000, 0.05);
      last = time;
      clock += dt;

      const input = demo ? autopilot(ride) : inputFrom(held, pointer);
      step(ride, input, dt);
      if (stepWeather(weather, ride.storm, dt)) sound?.thunder();
      if (ride.ending) {
        ended += dt;
        if (!demo && !recorded) {
          recordScore(brakeman.id, rideScore(ride).total);
          recorded = true;
        }
        if (demo && ended > DEMO_PAUSE) newRide();
      }

      sound?.update(
        {
          speed: ride.v,
          onLift: segmentAt(ride.course, ride.s).kind === 'lift',
          braking: ride.braking,
          danger: danger(ride),
          stopped: ride.ending !== null,
        },
        dt,
      );
      draw(ctx, {
        ride,
        nodes,
        demo,
        reducedMotion,
        flash: flashLevel(weather),
        muted,
        ended,
        clock,
      });
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      sound?.close();
    };
  },
};

export default brakeman;
