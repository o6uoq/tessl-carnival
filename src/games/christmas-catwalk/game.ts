import { canvasFont, recordScore, theme, type CarnivalGame } from '../../carnival';

const { width: WIDTH, height: HEIGHT } = theme.canvas;

export const ROUND_SECONDS = 60;
/** The middle of the stage, where the spotlight shines. */
export const SPOTLIGHT_X = WIDTH / 2;
/** Pixels either side of the spotlight's centre, edges included. */
export const PERFECT_WINDOW = 20;
export const GOOD_WINDOW = 50;
/** A key press reaches the nearest waiting dancer up to this far from the spotlight. */
export const PRESS_REACH = 90;
export const POINTS = { perfect: 100, good: 50 } as const;
export const SHOWSTOPPER_EVERY = 10;
export const SHOWSTOPPER_BONUS = 3;
export const HITS_PER_MULTIPLIER = 5;
export const MAX_MULTIPLIER = 4;
export const SPEED = { start: 140, perSecond: 2, max: 240 } as const;
export const SNOW = { light: 40, perCombo: 4, max: 200 } as const;
export const DANCER_GAP = 160;
const LINEUP_SIZE = 120;
const STAGE_Y = 380;

export type Move = 'left' | 'up' | 'right' | 'down';
export type Judgement = 'perfect' | 'good' | 'miss';
export type Outfit =
  | 'santa-suit'
  | 'mrs-claus-dress'
  | 'elf-costume'
  | 'reindeer-onesie'
  | 'tinsel-jumpsuit'
  | 'gold-sequins';
export type Dance = 'bob' | 'sway' | 'spin' | 'kick' | 'jazz-hands';

export const MOVES: readonly Move[] = ['left', 'up', 'right', 'down'];
/** Everyday outfits. Gold sequins are saved for the showstoppers. */
export const OUTFITS: readonly Outfit[] = [
  'santa-suit',
  'mrs-claus-dress',
  'elf-costume',
  'reindeer-onesie',
  'tinsel-jumpsuit',
];
export const DANCES: readonly Dance[] = ['bob', 'sway', 'spin', 'kick', 'jazz-hands'];

export interface Dancer {
  x: number;
  move: Move;
  outfit: Outfit;
  dance: Dance;
  showstopper: boolean;
  judgement?: Judgement;
}

export interface Flake {
  x: number;
  y: number;
  speed: number;
  size: number;
}

export interface CatwalkState {
  dancers: Dancer[];
  flakes: Flake[];
  elapsed: number;
  score: number;
  combo: number;
  bestCombo: number;
  counts: Record<Judgement, number>;
  /** The latest judgement, shown under the spotlight for a moment. */
  feedback?: { judgement: Judgement; points: number; age: number };
  phase: 'playing' | 'over';
}

export type Random = () => number;

const pick = <T>(items: readonly T[], random: Random): T =>
  items[Math.min(Math.floor(random() * items.length), items.length - 1)];

/** Every tenth dancer (the 10th, 20th, ...) is a showstopper. */
export function isShowstopper(index: number): boolean {
  return (index + 1) % SHOWSTOPPER_EVERY === 0;
}

/** The round's dancers, queued off stage to the right, one gap apart. */
export function createLineup(count: number, random: Random = Math.random): Dancer[] {
  return Array.from({ length: count }, (_, i) => {
    const showstopper = isShowstopper(i);
    return {
      x: WIDTH + DANCER_GAP / 2 + i * DANCER_GAP,
      move: pick(MOVES, random),
      outfit: showstopper ? 'gold-sequins' : pick(OUTFITS, random),
      dance: pick(DANCES, random),
      showstopper,
    };
  });
}

export function createState(random: Random = Math.random): CatwalkState {
  return {
    dancers: createLineup(LINEUP_SIZE, random),
    flakes: [],
    elapsed: 0,
    score: 0,
    combo: 0,
    bestCombo: 0,
    counts: { perfect: 0, good: 0, miss: 0 },
    phase: 'playing',
  };
}

/** Scroll speed in px/s: rises slowly through the round, up to a cap. */
export function speedAt(elapsed: number): number {
  return Math.min(SPEED.start + Math.max(elapsed, 0) * SPEED.perSecond, SPEED.max);
}

/** x1, then one step up for every 5 hits in a row, up to x4. */
export function multiplierFor(combo: number): number {
  return Math.min(1 + Math.floor(combo / HITS_PER_MULTIPLIER), MAX_MULTIPLIER);
}

/** How many snowflakes should be falling: heavier as the combo grows, up to a cap. */
export function snowDensity(combo: number): number {
  return Math.min(SNOW.light + combo * SNOW.perCombo, SNOW.max);
}

/** Perfect, good or miss for a dancer this far from the spotlight's centre. */
export function judgeTiming(x: number): Judgement {
  const distance = Math.abs(x - SPOTLIGHT_X);
  if (distance <= PERFECT_WINDOW) return 'perfect';
  if (distance <= GOOD_WINDOW) return 'good';
  return 'miss';
}

/**
 * Points for a hit, before the combo it builds: the multiplier comes from the
 * hits in a row so far, and a showstopper triples it.
 */
export function pointsFor(judgement: Judgement, combo: number, showstopper: boolean): number {
  if (judgement === 'miss') return 0;
  return POINTS[judgement] * multiplierFor(combo) * (showstopper ? SHOWSTOPPER_BONUS : 1);
}

/** Records a judgement on a dancer that has not been judged yet. */
function judge(state: CatwalkState, dancer: Dancer, judgement: Judgement): void {
  const points = pointsFor(judgement, state.combo, dancer.showstopper);
  dancer.judgement = judgement;
  state.counts[judgement] += 1;
  state.score += points;
  state.combo = judgement === 'miss' ? 0 : state.combo + 1;
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  state.feedback = { judgement, points, age: 0 };
}

/**
 * The player presses a move. It judges the waiting dancer nearest the
 * spotlight, if one is within reach; the wrong move is a miss. Returns the
 * judgement, or null when the press reached nobody.
 */
export function press(state: CatwalkState, move: Move): Judgement | null {
  if (state.phase !== 'playing') return null;
  let nearest: Dancer | undefined;
  for (const dancer of state.dancers) {
    if (dancer.judgement) continue;
    const distance = Math.abs(dancer.x - SPOTLIGHT_X);
    if (distance > PRESS_REACH) continue;
    if (!nearest || distance < Math.abs(nearest.x - SPOTLIGHT_X)) nearest = dancer;
  }
  if (!nearest) return null;
  const judgement = move === nearest.move ? judgeTiming(nearest.x) : 'miss';
  judge(state, nearest, judgement);
  return judgement;
}

/** Advances the round by `dt` seconds. */
export function step(state: CatwalkState, dt: number, random: Random = Math.random): void {
  if (state.phase !== 'playing') return;

  const distance = speedAt(state.elapsed) * dt;
  for (const dancer of state.dancers) {
    dancer.x -= distance;
    // Left the spotlight with no key press: a miss, counted once.
    if (!dancer.judgement && dancer.x < SPOTLIGHT_X - GOOD_WINDOW) judge(state, dancer, 'miss');
  }
  state.dancers = state.dancers.filter((d) => d.x > -DANCER_GAP);

  for (const flake of state.flakes) {
    flake.y += flake.speed * dt;
    flake.x += Math.sin((flake.y + flake.speed) / 40) * 15 * dt;
  }
  state.flakes = state.flakes.filter((f) => f.y < HEIGHT + 5);
  const wanted = snowDensity(state.combo);
  // Snow eases towards the wanted density rather than appearing in one frame.
  if (state.flakes.length > wanted) state.flakes.length = wanted;
  const add = Math.min(wanted - state.flakes.length, 4);
  for (let i = 0; i < add; i++) {
    state.flakes.push({
      x: random() * WIDTH,
      y: -5 - random() * 20,
      speed: 30 + random() * 50,
      size: 1.5 + random() * 2.5,
    });
  }

  if (state.feedback) state.feedback.age += dt;

  state.elapsed += dt;
  if (state.elapsed >= ROUND_SECONDS) {
    state.elapsed = ROUND_SECONDS;
    state.phase = 'over';
  }
}

const KEYS: Record<string, Move> = {
  ArrowLeft: 'left',
  ArrowUp: 'up',
  ArrowRight: 'right',
  ArrowDown: 'down',
  a: 'left',
  w: 'up',
  d: 'right',
  s: 'down',
};

/** The move for a keyboard key: the arrow keys, or WASD. */
export function moveForKey(key: string): Move | undefined {
  return KEYS[key.length === 1 ? key.toLowerCase() : key];
}

const ARROWS: Record<Move, string> = { left: '←', up: '↑', right: '→', down: '↓' };

function drawStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const radius = i % 2 === 0 ? r : r * 0.45;
    ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  }
  ctx.closePath();
  ctx.fill();
}

/** One dancer, drawn around their feet at (0, 0) and facing the audience. */
function drawDancer(ctx: CanvasRenderingContext2D, dancer: Dancer, time: number) {
  const { colors } = theme;
  const beat = time * 6 + dancer.x / 30;
  const swing = Math.sin(beat);

  ctx.save();
  if (dancer.dance === 'bob') ctx.translate(0, -Math.abs(swing) * 10);
  if (dancer.dance === 'sway') ctx.rotate(swing * 0.15);
  if (dancer.dance === 'spin') ctx.scale(Math.cos(beat / 2), 1);

  const body = {
    'santa-suit': colors.stripeA,
    'mrs-claus-dress': colors.stripeA,
    'elf-costume': colors.stripeA,
    'reindeer-onesie': colors.wood,
    'tinsel-jumpsuit': colors.muted,
    'gold-sequins': colors.accent,
  }[dancer.outfit];
  const trim = colors.stripeB;

  // Legs, with one kicking out on the beat.
  ctx.strokeStyle = dancer.outfit === 'elf-costume' ? colors.stripeB : body;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  const kick = dancer.dance === 'kick' ? Math.max(swing, 0) * 22 : 0;
  ctx.beginPath();
  ctx.moveTo(-6, -36);
  ctx.lineTo(-8, 0);
  ctx.moveTo(6, -36);
  ctx.lineTo(8 + kick, -kick * 0.8);
  ctx.stroke();

  // Body.
  ctx.fillStyle = body;
  if (dancer.outfit === 'mrs-claus-dress') {
    ctx.beginPath();
    ctx.moveTo(-10, -78);
    ctx.lineTo(10, -78);
    ctx.lineTo(22, -28);
    ctx.lineTo(-22, -28);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = trim;
    ctx.fillRect(-23, -32, 46, 6);
  } else {
    ctx.beginPath();
    ctx.roundRect(-14, -80, 28, 48, 8);
    ctx.fill();
    ctx.fillStyle = trim;
    if (dancer.outfit === 'santa-suit') {
      ctx.fillRect(-14, -52, 28, 6);
      ctx.fillStyle = colors.accent;
      ctx.fillRect(-4, -52, 8, 6);
    } else if (dancer.outfit === 'elf-costume') {
      for (let i = 0; i < 3; i++) ctx.fillRect(-14, -74 + i * 14, 28, 5);
    } else if (dancer.outfit === 'reindeer-onesie') {
      ctx.beginPath();
      ctx.ellipse(0, -56, 8, 14, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (dancer.outfit === 'tinsel-jumpsuit' || dancer.outfit === 'gold-sequins') {
    ctx.fillStyle = dancer.outfit === 'gold-sequins' ? colors.stripeB : colors.accent;
    for (let i = 0; i < 8; i++) {
      const sparkle = (Math.floor(beat * 2) + i) % 3 === 0;
      if (sparkle) ctx.fillRect(-10 + ((i * 7) % 20), -76 + i * 5, 3, 3);
    }
  }

  // Arms: jazz hands go up and wave, everyone else swings along.
  ctx.strokeStyle = body;
  ctx.lineWidth = 5;
  const jazz = dancer.dance === 'jazz-hands';
  const armY = jazz ? -104 : -48 + swing * 8;
  const armX = jazz ? 22 + swing * 4 : 22;
  ctx.beginPath();
  ctx.moveTo(-12, -74);
  ctx.lineTo(-armX, armY);
  ctx.moveTo(12, -74);
  ctx.lineTo(armX, jazz ? armY : -48 - swing * 8);
  ctx.stroke();
  ctx.fillStyle = colors.text;
  ctx.beginPath();
  ctx.arc(-armX, armY, jazz ? 5 : 3.5, 0, Math.PI * 2);
  ctx.arc(armX, jazz ? armY : -48 - swing * 8, jazz ? 5 : 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Head.
  ctx.fillStyle = colors.text;
  ctx.beginPath();
  ctx.arc(0, -92, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colors.background;
  ctx.beginPath();
  ctx.arc(-4, -94, 1.8, 0, Math.PI * 2);
  ctx.arc(4, -94, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = colors.stripeA;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -90, 5, 0.2, Math.PI - 0.2);
  ctx.stroke();

  // Headwear.
  if (dancer.outfit === 'santa-suit' || dancer.outfit === 'mrs-claus-dress') {
    ctx.fillStyle = colors.stripeA;
    ctx.beginPath();
    ctx.moveTo(-12, -102);
    ctx.lineTo(12, -102);
    ctx.lineTo(16, -122);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = colors.stripeB;
    ctx.fillRect(-13, -104, 26, 5);
    ctx.beginPath();
    ctx.arc(16, -122, 4, 0, Math.PI * 2);
    ctx.fill();
  } else if (dancer.outfit === 'elf-costume') {
    ctx.fillStyle = colors.stripeA;
    ctx.beginPath();
    ctx.moveTo(-12, -101);
    ctx.lineTo(12, -101);
    ctx.lineTo(-20, -126);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = colors.accent;
    ctx.beginPath();
    ctx.arc(-20, -126, 3.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (dancer.outfit === 'reindeer-onesie') {
    ctx.strokeStyle = colors.wood;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(side * 7, -102);
      ctx.lineTo(side * 14, -122);
      ctx.moveTo(side * 11, -114);
      ctx.lineTo(side * 20, -116);
    }
    ctx.stroke();
    ctx.fillStyle = colors.stripeA;
    ctx.beginPath();
    ctx.arc(0, -89, 3, 0, Math.PI * 2);
    ctx.fill();
  } else if (dancer.outfit === 'tinsel-jumpsuit') {
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, -96, 14, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  } else {
    ctx.fillStyle = colors.accent;
    drawStar(ctx, 0, -114, 10);
  }
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, state: CatwalkState, time: number) {
  const { colors } = theme;

  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Festive awning.
  const stripe = WIDTH / 16;
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? colors.stripeA : colors.stripeB;
    ctx.fillRect(i * stripe, 0, stripe, 30);
  }
  // Fairy lights under the awning.
  for (let i = 0; i < 32; i++) {
    const on = (i + Math.floor(time * 3)) % 3 !== 0;
    ctx.fillStyle = on ? colors.accent : colors.muted;
    ctx.beginPath();
    ctx.arc(i * (WIDTH / 32) + 12, 40 + (i % 2) * 4, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stage.
  ctx.fillStyle = colors.surface;
  ctx.fillRect(0, STAGE_Y, WIDTH, HEIGHT - STAGE_Y);
  ctx.fillStyle = colors.accent;
  ctx.fillRect(0, STAGE_Y, WIDTH, 3);

  // Spotlight, with the good and perfect windows marked on the floor.
  ctx.fillStyle = colors.accent;
  ctx.globalAlpha = 0.12;
  ctx.beginPath();
  ctx.moveTo(SPOTLIGHT_X - 20, 50);
  ctx.lineTo(SPOTLIGHT_X + 20, 50);
  ctx.lineTo(SPOTLIGHT_X + GOOD_WINDOW + 20, STAGE_Y + 10);
  ctx.lineTo(SPOTLIGHT_X - GOOD_WINDOW - 20, STAGE_Y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 0.25;
  ctx.beginPath();
  ctx.ellipse(SPOTLIGHT_X, STAGE_Y + 10, GOOD_WINDOW, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.ellipse(SPOTLIGHT_X, STAGE_Y + 10, PERFECT_WINDOW, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  for (const dancer of state.dancers) {
    if (dancer.x < -60 || dancer.x > WIDTH + 60) continue;
    ctx.save();
    ctx.translate(dancer.x, STAGE_Y + 10);
    drawDancer(ctx, dancer, time);
    ctx.restore();

    if (!dancer.judgement) {
      ctx.fillStyle = dancer.showstopper ? colors.accent : colors.text;
      ctx.font = canvasFont('title', 'bold');
      ctx.textAlign = 'center';
      ctx.fillText(ARROWS[dancer.move], dancer.x, STAGE_Y - 140);
      if (dancer.showstopper) {
        ctx.font = canvasFont('small', 'bold');
        ctx.fillText('SHOWSTOPPER x3', dancer.x, STAGE_Y - 176);
      }
    }
  }

  ctx.fillStyle = colors.stripeB;
  for (const flake of state.flakes) {
    ctx.beginPath();
    ctx.arc(flake.x, flake.y, flake.size, 0, Math.PI * 2);
    ctx.fill();
  }

  if (state.feedback && state.feedback.age < 0.6) {
    const { judgement, points } = state.feedback;
    ctx.globalAlpha = 1 - state.feedback.age / 0.6;
    ctx.fillStyle = judgement === 'miss' ? colors.danger : colors.accent;
    ctx.font = canvasFont('title', 'bold');
    ctx.textAlign = 'center';
    const label =
      judgement === 'miss' ? 'Miss' : `${judgement === 'perfect' ? 'Perfect' : 'Good'} +${points}`;
    ctx.fillText(label, SPOTLIGHT_X, 90);
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = colors.text;
  ctx.font = canvasFont('body', 'bold');
  ctx.textAlign = 'left';
  ctx.fillText(`Score ${state.score}`, 16, HEIGHT - 20);
  ctx.textAlign = 'center';
  ctx.fillText(`Combo ${state.combo}  x${multiplierFor(state.combo)}`, WIDTH / 2, HEIGHT - 20);
  ctx.textAlign = 'right';
  ctx.fillText(`Time ${Math.ceil(ROUND_SECONDS - state.elapsed)}`, WIDTH - 16, HEIGHT - 20);

  if (state.phase === 'over') {
    ctx.fillStyle = colors.background;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.fillStyle = colors.accent;
    ctx.font = canvasFont('title', 'bold');
    ctx.fillText(`That's a wrap! You scored ${state.score}`, WIDTH / 2, HEIGHT / 2 - 50);
    ctx.fillStyle = colors.text;
    ctx.font = canvasFont('body');
    ctx.fillText(`Best combo ${state.bestCombo}`, WIDTH / 2, HEIGHT / 2);
    ctx.fillText(
      `Perfect ${state.counts.perfect}   Good ${state.counts.good}   Missed ${state.counts.miss}`,
      WIDTH / 2,
      HEIGHT / 2 + 30,
    );
    ctx.fillStyle = colors.muted;
    ctx.fillText('Press Enter or click to play again', WIDTH / 2, HEIGHT / 2 + 80);
  }
}

export const christmasCatwalk: CarnivalGame = {
  id: 'christmas-catwalk',
  name: 'Christmas Catwalk',
  description:
    'Hit the arrow as each glam Christmas dancer struts into the spotlight. Keep the combo going and the snow piles on.',

  start(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;

    let state = createState();
    let scoreRecorded = false;
    const restart = () => {
      state = createState();
      scoreRecorded = false;
    };

    const onKey = (event: KeyboardEvent) => {
      if (state.phase === 'over') {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          restart();
        }
        return;
      }
      const move = moveForKey(event.key);
      if (!move) return;
      // Arrow keys would otherwise scroll the page.
      event.preventDefault();
      if (!event.repeat) press(state, move);
    };
    const onDown = () => {
      if (state.phase === 'over') restart();
    };
    window.addEventListener('keydown', onKey);
    canvas.addEventListener('pointerdown', onDown);

    let frame = 0;
    let last = performance.now();
    const loop = (time: number) => {
      // Cap the step so a background tab doesn't teleport everything.
      const dt = Math.min((time - last) / 1000, 0.05);
      last = time;
      step(state, dt);
      if (state.phase === 'over' && !scoreRecorded) {
        recordScore(christmasCatwalk.id, state.score);
        scoreRecorded = true;
      }
      draw(ctx, state, time / 1000);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKey);
      canvas.removeEventListener('pointerdown', onDown);
    };
  },
};

export default christmasCatwalk;
