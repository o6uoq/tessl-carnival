/** Every sound, synthesised with the Web Audio API. No audio files. */

export interface SoundFrame {
  /** Speed, m/s. */
  speed: number;
  onLift: boolean;
  braking: boolean;
  /** How near a g-force is to its limit: 0 is fine, 1 is at the limit. */
  danger: number;
  /** True once the ride has ended: everything falls quiet. */
  stopped: boolean;
}

export interface Sound {
  update(frame: SoundFrame, dt: number): void;
  thunder(): void;
  toggleMute(): boolean;
  close(): void;
}

const MASTER = 0.18;

function noiseBuffer(context: AudioContext, seconds: number): AudioBuffer {
  const buffer = context.createBuffer(
    1,
    Math.floor(context.sampleRate * seconds),
    context.sampleRate,
  );
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/**
 * Starts the sound. Call it from a key press or a click, because browsers
 * block sound before that. Returns undefined when there is no AudioContext.
 */
export function createSound(): Sound | undefined {
  const Context = window.AudioContext;
  if (!Context) return undefined;
  let context: AudioContext;
  try {
    context = new Context();
  } catch {
    return undefined;
  }

  const master = context.createGain();
  master.gain.value = MASTER;
  master.connect(context.destination);
  const noise = noiseBuffer(context, 2);

  function loop(filterType: BiquadFilterType, frequency: number, q = 1) {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const gain = context.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(master);
    source.start();
    return { filter, gain };
  }

  const rumble = loop('lowpass', 120);
  const wind = loop('bandpass', 800, 0.6);

  const squeal = context.createOscillator();
  squeal.type = 'sawtooth';
  squeal.frequency.value = 2200;
  const squealFilter = context.createBiquadFilter();
  squealFilter.type = 'bandpass';
  squealFilter.frequency.value = 2400;
  squealFilter.Q.value = 8;
  const squealGain = context.createGain();
  squealGain.gain.value = 0;
  squeal.connect(squealFilter).connect(squealGain).connect(master);
  squeal.start();

  function blip(frequency: number, length: number, volume: number, type: OscillatorType) {
    const now = context.currentTime;
    const osc = context.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    osc.frequency.exponentialRampToValueAtTime(frequency * 0.5, now + length);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + length);
    osc.connect(gain).connect(master);
    osc.start(now);
    osc.stop(now + length);
  }

  let clack = 0;
  let beat = 0;
  let muted = false;

  return {
    update(frame, dt) {
      if (context.state === 'suspended') void context.resume();
      const now = context.currentTime;
      const speed = frame.stopped ? 0 : frame.speed;
      const fast = Math.min(speed / 25, 1.2);
      rumble.gain.gain.setTargetAtTime(0.5 * fast, now, 0.1);
      rumble.filter.frequency.setTargetAtTime(80 + speed * 6, now, 0.1);
      wind.gain.gain.setTargetAtTime(0.35 * fast * fast, now, 0.2);
      wind.filter.frequency.setTargetAtTime(500 + speed * 40, now, 0.2);
      const squealing = frame.braking && !frame.stopped && speed > 0.5;
      squealGain.gain.setTargetAtTime(
        squealing ? 0.04 + 0.12 * Math.min(speed / 20, 1) : 0,
        now,
        0.05,
      );
      squeal.frequency.setTargetAtTime(1800 + speed * 30, now, 0.1);

      // The chain clacks once for every link that passes.
      if (frame.onLift && !frame.stopped) {
        clack += speed * dt;
        if (clack > 0.6) {
          clack = 0;
          blip(900, 0.04, 0.25, 'square');
        }
      }

      // A heartbeat when a g gauge is in its danger zone, faster near the limit.
      if (frame.danger > 0.75 && !frame.stopped) {
        beat -= dt;
        if (beat <= 0) {
          beat = 1.1 - Math.min(frame.danger, 1) * 0.7;
          blip(60, 0.15, 0.9, 'sine');
          setTimeout(() => context.state !== 'closed' && blip(55, 0.15, 0.6, 'sine'), 180);
        }
      } else {
        beat = 0;
      }
    },
    thunder() {
      const now = context.currentTime;
      const source = context.createBufferSource();
      source.buffer = noise;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      const gain = context.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(1.2, now + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2);
      source.connect(filter).connect(gain).connect(master);
      source.start(now);
      source.stop(now + 2);
    },
    toggleMute() {
      muted = !muted;
      master.gain.setTargetAtTime(muted ? 0 : MASTER, context.currentTime, 0.05);
      return muted;
    },
    close() {
      void context.close();
    },
  };
}
