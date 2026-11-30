import { canvasFont, recordScore, theme, type CarnivalGame } from '../../carnival';

const { width: WIDTH, height: HEIGHT } = theme.canvas;

export const ROUND_TIME = 45;
/** Fraction of the mug filled per second while you hold to pour. */
export const POUR_RATE = 0.5;
/** Fraction of the mug drunk per second while you hold to drink. */
export const DRINK_RATE = 0.6;
/** How fast a freshly poured mug cools, in heat per second. */
export const COOL_RATE = 0.6;
/** Drinking while the heat is above this scalds you. */
export const SCALD_HEAT = 0.4;
export const SCALD_PENALTY = 10;
/** Seconds you wait after a scald or a spill. */
export const PAUSE_TIME = 1;
export const MAX_POUR_POINTS = 50;
export const DRINK_POINTS = 30;
/** How far from the fill line a pour still scores anything. */
const POUR_TOLERANCE = 0.25;
/** The fill line for each mug, in turn. */
export const FILL_LINES = [0.7, 0.85, 0.6, 0.9, 0.75] as const;

const MUG = { x: WIDTH / 2 - 80, y: 170, width: 160, height: 220 } as const;
const LADLE = { x: WIDTH / 2 + 10, y: 120 } as const;

export interface MulledWineState {
  phase: 'pouring' | 'drinking' | 'spilled' | 'over';
  /** How full the mug is, from 0 (empty) to 1 (brim). */
  level: number;
  /** The fill line to pour to. */
  fillLine: number;
  /** How full the mug was when you stopped pouring. */
  poured: number;
  /** 1 when just poured, cooling to 0. */
  heat: number;
  holding: boolean;
  /** Seconds left of a scald or spill pause. */
  pause: number;
  timeLeft: number;
  /** Mugs started this round, counting the current one. */
  mug: number;
  /** Mugs drunk to the bottom. */
  drunk: number;
  score: number;
  /** The last thing that happened, shown above the mug. */
  message: string;
}

export function createState(): MulledWineState {
  return {
    phase: 'pouring',
    level: 0,
    fillLine: FILL_LINES[0],
    poured: 0,
    heat: 1,
    holding: false,
    pause: 0,
    timeLeft: ROUND_TIME,
    mug: 1,
    drunk: 0,
    score: 0,
    message: 'Hold to pour up to the gold line',
  };
}

/** Up to 50 points for stopping on the fill line, falling to 0 a quarter of a mug away. */
export function pourScore(level: number, fillLine: number): number {
  const off = Math.abs(level - fillLine);
  return Math.round(MAX_POUR_POINTS * Math.max(0, 1 - off / POUR_TOLERANCE));
}

/** 30 points for a full mug drunk, less for a mug poured short. */
export function drinkScore(poured: number): number {
  return Math.round(DRINK_POINTS * poured);
}

function nextMug(state: MulledWineState): void {
  state.phase = 'pouring';
  state.level = 0;
  state.poured = 0;
  state.heat = 1;
  state.holding = false;
  state.fillLine = FILL_LINES[state.mug % FILL_LINES.length];
  state.mug += 1;
}

/** The player starts holding: pouring or drinking, depending on the phase. */
export function press(state: MulledWineState): void {
  if (state.phase === 'pouring' || state.phase === 'drinking') state.holding = true;
}

/** The player lets go. Letting go while pouring finishes the pour and scores it. */
export function release(state: MulledWineState): void {
  if (!state.holding) return;
  state.holding = false;
  if (state.phase !== 'pouring' || state.level === 0) return;
  const points = pourScore(state.level, state.fillLine);
  state.score += points;
  state.poured = state.level;
  state.heat = 1;
  state.phase = 'drinking';
  state.message = `Poured! +${points}. Let it cool, then hold to drink`;
}

/** Advances the game by `dt` seconds. */
export function step(state: MulledWineState, dt: number): void {
  if (state.phase === 'over') return;

  state.timeLeft = Math.max(0, state.timeLeft - dt);
  if (state.timeLeft === 0) {
    state.phase = 'over';
    state.holding = false;
    return;
  }

  if (state.pause > 0) {
    state.pause = Math.max(0, state.pause - dt);
    if (state.pause === 0 && state.phase === 'spilled') nextMug(state);
    return;
  }

  if (state.phase === 'pouring' && state.holding) {
    state.level += POUR_RATE * dt;
    if (state.level >= 1) {
      state.level = 1;
      state.holding = false;
      state.phase = 'spilled';
      state.pause = PAUSE_TIME;
      state.message = 'Spilled! That mug is wasted';
    }
    return;
  }

  if (state.phase !== 'drinking') return;
  state.heat = Math.max(0, state.heat - COOL_RATE * dt);
  if (!state.holding) return;

  if (state.heat > SCALD_HEAT) {
    state.score = Math.max(0, state.score - SCALD_PENALTY);
    state.holding = false;
    state.pause = PAUSE_TIME;
    state.message = `Too hot! -${SCALD_PENALTY}. Wait for the steam to die down`;
    return;
  }

  state.level = Math.max(0, state.level - DRINK_RATE * dt);
  if (state.level === 0) {
    const points = drinkScore(state.poured);
    state.score += points;
    state.drunk += 1;
    state.message = `Cheers! +${points}`;
    nextMug(state);
  }
}

function draw(ctx: CanvasRenderingContext2D, state: MulledWineState, time: number) {
  const { colors } = theme;

  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Stall awning, with a string of lights under it.
  const stripe = WIDTH / 16;
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? colors.stripeA : colors.stripeB;
    ctx.fillRect(i * stripe, 0, stripe, 40);
  }
  for (let i = 0; i < 20; i++) {
    const x = 20 + i * 40;
    ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 3 + i);
    ctx.fillStyle = colors.accent;
    ctx.beginPath();
    ctx.arc(x, 52 + Math.sin(i * 0.8) * 4, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Counter.
  ctx.fillStyle = colors.wood;
  ctx.fillRect(0, MUG.y + MUG.height, WIDTH, HEIGHT - MUG.y - MUG.height);

  const drinking = state.phase === 'drinking' && state.holding && state.pause === 0;
  ctx.save();
  // Tip the mug towards you while you drink.
  ctx.translate(MUG.x + MUG.width / 2, MUG.y + MUG.height);
  ctx.rotate(drinking ? -0.12 : 0);
  ctx.translate(-(MUG.x + MUG.width / 2), -(MUG.y + MUG.height));

  // Handle.
  ctx.strokeStyle = colors.surface;
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(MUG.x + MUG.width, MUG.y + MUG.height / 2, 50, -Math.PI / 2, Math.PI / 2);
  ctx.stroke();

  // Glass mug.
  ctx.fillStyle = colors.surface;
  ctx.fillRect(MUG.x, MUG.y, MUG.width, MUG.height);

  // The wine, with a gentle slosh on top.
  if (state.level > 0) {
    const top = MUG.y + MUG.height * (1 - state.level);
    const wave = state.holding ? 6 : 2;
    ctx.fillStyle = colors.stripeA;
    ctx.beginPath();
    ctx.moveTo(MUG.x, MUG.y + MUG.height);
    for (let x = 0; x <= MUG.width; x += 8) {
      ctx.lineTo(MUG.x + x, top + Math.sin(time * 6 + x / 18) * wave);
    }
    ctx.lineTo(MUG.x + MUG.width, MUG.y + MUG.height);
    ctx.closePath();
    ctx.fill();

    // Orange slice and cinnamon stick floating on top.
    const bob = Math.sin(time * 2) * 3;
    ctx.fillStyle = colors.accent;
    ctx.beginPath();
    ctx.arc(MUG.x + 50, top + 4 + bob, 16, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = colors.wood;
    ctx.fillRect(MUG.x + 85, top - 2 - bob, 50, 7);
  }

  // Gold fill line.
  if (state.phase === 'pouring' || state.phase === 'spilled') {
    const lineY = MUG.y + MUG.height * (1 - state.fillLine);
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(MUG.x - 16, lineY);
    ctx.lineTo(MUG.x + MUG.width + 16, lineY);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();

  // Ladle, tipping and pouring a stream while you hold.
  const pouring = state.phase === 'pouring' && state.holding;
  ctx.save();
  ctx.translate(LADLE.x, LADLE.y);
  ctx.rotate(pouring ? 0.6 : 0);
  ctx.fillStyle = colors.muted;
  ctx.fillRect(0, -4, 140, 8);
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI);
  ctx.fill();
  ctx.restore();
  if (pouring) {
    const bottom = MUG.y + MUG.height * (1 - state.level);
    ctx.fillStyle = colors.stripeA;
    ctx.fillRect(LADLE.x - 22, LADLE.y + 10, 8 + Math.sin(time * 20) * 2, bottom - LADLE.y - 10);
  }

  // Spilled wine running down the mug.
  if (state.phase === 'spilled') {
    ctx.fillStyle = colors.stripeA;
    const run = (1 - state.pause / PAUSE_TIME) * MUG.height;
    ctx.fillRect(MUG.x - 6, MUG.y, 8, run);
    ctx.fillRect(MUG.x + MUG.width - 2, MUG.y, 8, run * 0.8);
  }

  // Steam while it's hot.
  if (state.phase === 'drinking' && state.heat > 0) {
    ctx.strokeStyle = state.heat > SCALD_HEAT ? colors.danger : colors.muted;
    ctx.lineWidth = 4;
    ctx.globalAlpha = Math.min(1, state.heat + 0.2);
    const top = MUG.y + MUG.height * (1 - state.level);
    for (let i = 0; i < 3; i++) {
      const x = MUG.x + 40 + i * 40;
      ctx.beginPath();
      for (let y = 0; y < 70; y += 5) {
        const px = x + Math.sin(time * 4 + y / 10 + i) * 8;
        if (y === 0) ctx.moveTo(px, top - 10 - y);
        else ctx.lineTo(px, top - 10 - y);
      }
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = colors.text;
  ctx.font = canvasFont('body');
  ctx.textAlign = 'center';
  ctx.fillText(state.message, WIDTH / 2, 88);

  ctx.font = canvasFont('body', 'bold');
  ctx.textAlign = 'left';
  ctx.fillText(`Score ${state.score}`, 16, HEIGHT - 20);
  ctx.textAlign = 'center';
  ctx.fillText(`Mugs drunk ${state.drunk}`, WIDTH / 2, HEIGHT - 20);
  ctx.textAlign = 'right';
  ctx.fillText(`Time ${Math.ceil(state.timeLeft)}s`, WIDTH - 16, HEIGHT - 20);

  if (state.phase === 'over') {
    ctx.fillStyle = colors.background;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.fillStyle = colors.accent;
    ctx.font = canvasFont('title', 'bold');
    ctx.fillText(`Last orders! You scored ${state.score}`, WIDTH / 2, HEIGHT / 2);
    ctx.fillStyle = colors.text;
    ctx.font = canvasFont('body');
    ctx.fillText('Click to play again', WIDTH / 2, HEIGHT / 2 + 40);
  }
}

export const mulledWine: CarnivalGame = {
  id: 'mulled-wine',
  name: 'Mulled Wine',
  description: 'Pour to the line, let it cool, then drink up before last orders.',

  start(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;

    let state = createState();
    let scoreRecorded = false;

    const onDown = () => {
      if (state.phase === 'over') {
        state = createState();
        scoreRecorded = false;
      } else {
        press(state);
      }
    };
    const onUp = () => release(state);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointerleave', onUp);
    canvas.addEventListener('pointercancel', onUp);

    let frame = 0;
    let last = performance.now();
    const loop = (time: number) => {
      // Cap the step so a background tab doesn't drain the clock.
      const dt = Math.min((time - last) / 1000, 0.05);
      last = time;
      step(state, dt);
      if (state.phase === 'over' && !scoreRecorded) {
        recordScore(mulledWine.id, state.score);
        scoreRecorded = true;
      }
      draw(ctx, state, time / 1000);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointerleave', onUp);
      canvas.removeEventListener('pointercancel', onUp);
    };
  },
};

export default mulledWine;
