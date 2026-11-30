import { canvasFont, recordScore, theme, type CarnivalGame } from '../../carnival';

const { width: WIDTH, height: HEIGHT } = theme.canvas;

export const ROUND_TIME = 60;
export const INGREDIENTS = ['orange', 'cinnamon', 'clove', 'anise', 'honey'] as const;
export const SPOILERS = ['ice', 'sock'] as const;
export type Ingredient = (typeof INGREDIENTS)[number];
export type Spoiler = (typeof SPOILERS)[number];
export type ItemKind = Ingredient | Spoiler;

export const INGREDIENT_POINTS = 10;
export const SPOILER_PENALTY = 15;
/** How much a caught spoiler cools the pot. */
export const SPOILER_CHILL = 0.2;
export const PERFECT_BATCH_BONUS = 100;
export const RECIPE_LENGTH = 3;
export const MAX_MULTIPLIER = 3;
/** Good catches in a row needed for each step up the multiplier. */
export const STREAK_STEP = 5;

/** Heat runs from 0 (cold) to 1. The pot mulls between these two. */
export const MULL_MIN = 0.35;
export const BOIL_HEAT = 0.85;
/** Where the heat drops back to after the pot boils over. */
export const BOIL_RESET = 0.6;
export const START_HEAT = 0.55;
/** Heat lost per second. */
export const HEAT_DRIFT = 0.06;
/** Heat gained per second while stoking, before the drift. */
export const STOKE_RATE = 0.3;

export const POT_WIDTH = 120;
export const POT_TOP = HEIGHT - 90;
const POT_HEIGHT = 60;
export const POT_SPEED = 420;
/** How far below the rim an item can be and still drop into the pot. */
const CATCH_DEPTH = 24;
export const ITEM_RADIUS = 16;
export const START_FALL_SPEED = 120;
/** Extra falling speed per second of the round. */
export const FALL_ACCELERATION = 2;
export const SPAWN_EVERY = 0.7;
export const SPOILER_CHANCE = 0.25;
/** Chance a falling ingredient is the next one the recipe needs. */
const RECIPE_HELP = 0.4;

export const NAMES: Record<ItemKind, string> = {
  orange: 'Orange slice',
  cinnamon: 'Cinnamon stick',
  clove: 'Cloves',
  anise: 'Star anise',
  honey: 'Honey',
  ice: 'Ice cube',
  sock: 'Old sock',
};

export interface FallingItem {
  kind: ItemKind;
  x: number;
  y: number;
}

export interface Steam {
  x: number;
  y: number;
  age: number;
}

export interface MulledWineStallState {
  phase: 'playing' | 'over';
  timeLeft: number;
  /** The centre of the pot. */
  potX: number;
  heat: number;
  items: FallingItem[];
  spawnTimer: number;
  score: number;
  /** Good catches in a row. */
  streak: number;
  recipe: Ingredient[];
  /** How many of the recipe's ingredients have gone in, in order. */
  recipeProgress: number;
  batches: number;
  boilOvers: number;
  steam: Steam[];
  /** The last thing that happened, shown above the pot. */
  message: string;
}

export interface Controls {
  left: boolean;
  right: boolean;
  stoke: boolean;
  /** Where the mouse wants the pot, or null to use the keys. */
  pointerX: number | null;
}

export const NO_CONTROLS: Controls = { left: false, right: false, stoke: false, pointerX: null };

export type Random = () => number;

function pick<T>(list: readonly T[], random: Random): T {
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))];
}

/** Three different ingredients, to catch in order. */
export function newRecipe(random: Random = Math.random): Ingredient[] {
  const pool: Ingredient[] = [...INGREDIENTS];
  const recipe: Ingredient[] = [];
  for (let i = 0; i < RECIPE_LENGTH; i++) {
    recipe.push(pool.splice(Math.min(pool.length - 1, Math.floor(random() * pool.length)), 1)[0]);
  }
  return recipe;
}

export function createState(random: Random = Math.random): MulledWineStallState {
  return {
    phase: 'playing',
    timeLeft: ROUND_TIME,
    potX: WIDTH / 2,
    heat: START_HEAT,
    items: [],
    spawnTimer: 0,
    score: 0,
    streak: 0,
    recipe: newRecipe(random),
    recipeProgress: 0,
    batches: 0,
    boilOvers: 0,
    steam: [],
    message: 'Hold Space to keep the pot mulling',
  };
}

export function isSpoiler(kind: ItemKind): kind is Spoiler {
  return (SPOILERS as readonly string[]).includes(kind);
}

export function heatZone(heat: number): 'cold' | 'mulling' | 'boiling' {
  if (heat < MULL_MIN) return 'cold';
  if (heat >= BOIL_HEAT) return 'boiling';
  return 'mulling';
}

/** x1 for the first five good catches in a row, x2 for the next five, then x3. */
export function multiplier(streak: number): number {
  return Math.min(MAX_MULTIPLIER, 1 + Math.floor(streak / STREAK_STEP));
}

export function fallSpeed(elapsed: number): number {
  return START_FALL_SPEED + FALL_ACCELERATION * elapsed;
}

/** Moves the pot towards the mouse, or with the keys, keeping it on the counter. */
export function movePot(state: MulledWineStallState, controls: Controls, dt: number): void {
  const reach = POT_SPEED * dt;
  if (controls.pointerX !== null) {
    const dx = controls.pointerX - state.potX;
    state.potX += Math.max(-reach, Math.min(reach, dx));
  } else {
    state.potX += ((controls.right ? 1 : 0) - (controls.left ? 1 : 0)) * reach;
  }
  state.potX = Math.max(POT_WIDTH / 2, Math.min(WIDTH - POT_WIDTH / 2, state.potX));
}

/**
 * Drifts the heat down, or stokes it up, clamped between 0 and 1. Reaching
 * the boil boils the pot over: the streak resets and the heat drops back.
 */
export function updateHeat(state: MulledWineStallState, stoking: boolean, dt: number): void {
  const change = (stoking ? STOKE_RATE : 0) - HEAT_DRIFT;
  state.heat = Math.max(0, Math.min(1, state.heat + change * dt));
  if (heatZone(state.heat) === 'boiling') boilOver(state);
}

export function boilOver(state: MulledWineStallState): void {
  state.streak = 0;
  state.heat = BOIL_RESET;
  state.boilOvers += 1;
  state.message = 'It boiled over! Streak lost';
}

/** Puts a caught item in the pot and scores it. */
export function catchItem(
  state: MulledWineStallState,
  kind: ItemKind,
  random: Random = Math.random,
): void {
  if (isSpoiler(kind)) {
    state.score = Math.max(0, state.score - SPOILER_PENALTY);
    state.heat = Math.max(0, state.heat - SPOILER_CHILL);
    state.streak = 0;
    state.message = `${NAMES[kind]}! -${SPOILER_PENALTY}`;
    return;
  }

  const mulling = heatZone(state.heat) === 'mulling';
  if (mulling) {
    const points = INGREDIENT_POINTS * multiplier(state.streak);
    state.score += points;
    state.streak += 1;
    state.message = `${NAMES[kind]} +${points}`;
  } else {
    state.message = 'Too cold to score: stoke the fire';
  }

  if (kind === state.recipe[state.recipeProgress]) {
    state.recipeProgress += 1;
  } else {
    // A wrong ingredient breaks the order, unless it starts the recipe again.
    state.recipeProgress = kind === state.recipe[0] ? 1 : 0;
  }

  if (state.recipeProgress === state.recipe.length) {
    state.batches += 1;
    state.recipe = newRecipe(random);
    state.recipeProgress = 0;
    if (mulling) {
      state.score += PERFECT_BATCH_BONUS;
      state.message = `Perfect batch! +${PERFECT_BATCH_BONUS}`;
    } else {
      state.message = 'Perfect batch, but the pot was cold';
    }
  }
}

export function isCaught(item: FallingItem, potX: number): boolean {
  return (
    item.y >= POT_TOP && item.y <= POT_TOP + CATCH_DEPTH && Math.abs(item.x - potX) <= POT_WIDTH / 2
  );
}

export function spawnItem(state: MulledWineStallState, random: Random = Math.random): FallingItem {
  let kind: ItemKind;
  if (random() < SPOILER_CHANCE) kind = pick(SPOILERS, random);
  else if (random() < RECIPE_HELP) kind = state.recipe[state.recipeProgress];
  else kind = pick(INGREDIENTS, random);
  const x = ITEM_RADIUS + random() * (WIDTH - ITEM_RADIUS * 2);
  return { kind, x, y: -ITEM_RADIUS };
}

/** Advances the game by `dt` seconds. */
export function step(
  state: MulledWineStallState,
  dt: number,
  controls: Controls = NO_CONTROLS,
  random: Random = Math.random,
): void {
  if (state.phase !== 'playing') return;

  state.timeLeft = Math.max(0, state.timeLeft - dt);
  movePot(state, controls, dt);
  updateHeat(state, controls.stoke, dt);

  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) {
    state.items.push(spawnItem(state, random));
    state.spawnTimer += SPAWN_EVERY;
  }

  const speed = fallSpeed(ROUND_TIME - state.timeLeft);
  const falling: FallingItem[] = [];
  for (const item of state.items) {
    item.y += speed * dt;
    if (isCaught(item, state.potX)) catchItem(state, item.kind, random);
    else if (item.y < HEIGHT + ITEM_RADIUS) falling.push(item);
  }
  state.items = falling;

  // More steam the hotter the pot.
  if (random() < state.heat * 12 * dt) {
    state.steam.push({ x: state.potX + (random() - 0.5) * POT_WIDTH * 0.6, y: POT_TOP, age: 0 });
  }
  for (const puff of state.steam) {
    puff.age += dt;
    puff.y -= 40 * dt;
  }
  state.steam = state.steam.filter((puff) => puff.age < 1.5);

  if (state.timeLeft === 0) {
    state.phase = 'over';
    state.items = [];
  }
}

function drawItem(ctx: CanvasRenderingContext2D, kind: ItemKind, x: number, y: number) {
  const { colors } = theme;
  const r = ITEM_RADIUS;
  ctx.save();
  ctx.translate(x, y);
  switch (kind) {
    case 'orange':
      ctx.fillStyle = colors.accent;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = colors.stripeB;
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
        ctx.stroke();
      }
      break;
    case 'cinnamon':
      ctx.rotate(0.5);
      ctx.fillStyle = colors.wood;
      ctx.fillRect(-r * 1.2, -r * 0.35, r * 2.4, r * 0.7);
      ctx.strokeStyle = colors.background;
      ctx.lineWidth = 1;
      ctx.strokeRect(-r * 1.2, -r * 0.35, r * 2.4, r * 0.7);
      break;
    case 'clove':
      ctx.fillStyle = colors.wood;
      for (const [dx, dy] of [
        [-6, 4],
        [6, 4],
        [0, -6],
      ]) {
        ctx.fillRect(dx - 2, dy - 6, 4, 12);
        ctx.beginPath();
        ctx.arc(dx, dy - 7, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    case 'anise':
      ctx.fillStyle = colors.wood;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const len = i % 2 === 0 ? r : r * 0.4;
        ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      }
      ctx.closePath();
      ctx.fill();
      break;
    case 'honey':
      ctx.fillStyle = colors.accent;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(r, r * 0.4, 0, r);
      ctx.quadraticCurveTo(-r, r * 0.4, 0, -r);
      ctx.fill();
      break;
    case 'ice':
      ctx.fillStyle = colors.water;
      ctx.fillRect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
      ctx.strokeStyle = colors.stripeB;
      ctx.lineWidth = 2;
      ctx.strokeRect(-r * 0.8, -r * 0.8, r * 1.6, r * 1.6);
      break;
    case 'sock':
      ctx.fillStyle = colors.muted;
      ctx.fillRect(-r * 0.4, -r, r * 0.8, r * 1.4);
      ctx.fillRect(-r * 0.4, r * 0.1, r * 1.2, r * 0.7);
      ctx.fillStyle = colors.danger;
      ctx.fillRect(-r * 0.4, -r, r * 0.8, r * 0.3);
      break;
  }
  ctx.restore();
}

function draw(ctx: CanvasRenderingContext2D, state: MulledWineStallState, time: number) {
  const { colors } = theme;

  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Stall awning.
  const stripe = WIDTH / 16;
  for (let i = 0; i < 16; i++) {
    ctx.fillStyle = i % 2 === 0 ? colors.stripeA : colors.stripeB;
    ctx.fillRect(i * stripe, 0, stripe, 40);
  }

  // Counter.
  ctx.fillStyle = colors.wood;
  ctx.fillRect(0, POT_TOP + POT_HEIGHT, WIDTH, HEIGHT - POT_TOP - POT_HEIGHT);

  for (const item of state.items) drawItem(ctx, item.kind, item.x, item.y);

  // Fire under the pot, taller the hotter it is.
  const left = state.potX - POT_WIDTH / 2;
  ctx.fillStyle = colors.danger;
  for (let i = 0; i < 5; i++) {
    const flicker = Math.sin(time * 12 + i * 2) * 3;
    const tall = 6 + state.heat * 18 + flicker;
    const fx = left + 14 + i * ((POT_WIDTH - 28) / 4);
    ctx.beginPath();
    ctx.moveTo(fx - 7, POT_TOP + POT_HEIGHT + 2);
    ctx.lineTo(fx, POT_TOP + POT_HEIGHT + 2 - tall);
    ctx.lineTo(fx + 7, POT_TOP + POT_HEIGHT + 2);
    ctx.fill();
  }

  // The pot and the wine in it.
  ctx.fillStyle = colors.surface;
  ctx.fillRect(left, POT_TOP, POT_WIDTH, POT_HEIGHT);
  ctx.fillStyle = colors.muted;
  ctx.fillRect(left - 8, POT_TOP - 4, POT_WIDTH + 16, 8);
  ctx.fillStyle = colors.stripeA;
  ctx.fillRect(left + 4, POT_TOP + 4, POT_WIDTH - 8, 10);

  // Bubbles, harder as the heat climbs.
  const bubbles = Math.round(state.heat * 8);
  ctx.fillStyle = colors.danger;
  for (let i = 0; i < bubbles; i++) {
    const bx = left + 12 + ((i * 37) % (POT_WIDTH - 24));
    const bob = Math.abs(Math.sin(time * (3 + state.heat * 8) + i)) * 6 * state.heat;
    ctx.beginPath();
    ctx.arc(bx, POT_TOP + 6 - bob, 3 + state.heat * 2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = colors.stripeB;
  for (const puff of state.steam) {
    ctx.globalAlpha = 0.5 * (1 - puff.age / 1.5);
    ctx.beginPath();
    ctx.arc(puff.x + Math.sin(puff.age * 4) * 6, puff.y, 6 + puff.age * 10, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Heat gauge on the right, with the mulling zone marked.
  const gauge = { x: WIDTH - 40, y: 70, width: 20, height: 280 };
  ctx.fillStyle = colors.surface;
  ctx.fillRect(gauge.x, gauge.y, gauge.width, gauge.height);
  const zoneTop = gauge.y + gauge.height * (1 - BOIL_HEAT);
  const zoneBottom = gauge.y + gauge.height * (1 - MULL_MIN);
  ctx.strokeStyle = colors.muted;
  ctx.lineWidth = 2;
  ctx.strokeRect(gauge.x - 4, zoneTop, gauge.width + 8, zoneBottom - zoneTop);
  const zone = heatZone(state.heat);
  ctx.fillStyle =
    zone === 'mulling' ? colors.accent : zone === 'cold' ? colors.water : colors.danger;
  const filled = gauge.height * state.heat;
  ctx.fillRect(gauge.x, gauge.y + gauge.height - filled, gauge.width, filled);
  ctx.fillStyle = colors.text;
  ctx.font = canvasFont('small');
  ctx.textAlign = 'center';
  ctx.fillText('Heat', gauge.x + gauge.width / 2, gauge.y + gauge.height + 20);

  // Recipe card.
  ctx.fillStyle = colors.surface;
  ctx.fillRect(16, 56, 190, 136);
  ctx.textAlign = 'left';
  ctx.fillStyle = colors.accent;
  ctx.font = canvasFont('body', 'bold');
  ctx.fillText('Recipe', 28, 80);
  ctx.font = canvasFont('small');
  state.recipe.forEach((kind, i) => {
    const y = 108 + i * 30;
    const done = i < state.recipeProgress;
    drawItem(ctx, kind, 40, y);
    ctx.fillStyle = done ? colors.muted : colors.text;
    ctx.fillText(`${done ? '✓ ' : ''}${NAMES[kind]}`, 64, y + 5);
  });

  ctx.fillStyle = colors.text;
  ctx.font = canvasFont('body', 'bold');
  ctx.textAlign = 'center';
  ctx.fillText(state.message, WIDTH / 2, 70);

  ctx.textAlign = 'left';
  ctx.fillText(`Score ${state.score}`, 16, HEIGHT - 12);
  ctx.textAlign = 'center';
  ctx.fillText(`Streak x${multiplier(state.streak)}`, WIDTH / 2, HEIGHT - 12);
  ctx.textAlign = 'right';
  ctx.fillText(`Time ${Math.ceil(state.timeLeft)}`, WIDTH - 16, HEIGHT - 12);

  if (state.phase === 'over') {
    ctx.fillStyle = colors.background;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.fillStyle = colors.accent;
    ctx.font = canvasFont('title', 'bold');
    ctx.fillText(`Market closed! You scored ${state.score}`, WIDTH / 2, HEIGHT / 2);
    ctx.fillStyle = colors.text;
    ctx.font = canvasFont('body');
    ctx.fillText(
      `Perfect batches: ${state.batches}. Click or press Enter to play again`,
      WIDTH / 2,
      HEIGHT / 2 + 40,
    );
  }
}

export const mulledWineStall: CarnivalGame = {
  id: 'mulled-wine-stall',
  name: 'Mulled Wine Stall',
  description: 'Catch the spices in order and keep the pot mulling before the market closes.',

  start(canvas) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;

    let state = createState();
    let scoreRecorded = false;
    const controls: Controls = { ...NO_CONTROLS };

    const restart = () => {
      state = createState();
      scoreRecorded = false;
    };

    const setKey = (event: KeyboardEvent, down: boolean) => {
      switch (event.key) {
        case 'ArrowLeft':
        case 'a':
        case 'A':
          controls.left = down;
          controls.pointerX = null;
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          controls.right = down;
          controls.pointerX = null;
          break;
        case ' ':
          controls.stoke = down;
          break;
        case 'Enter':
          if (down && state.phase === 'over') restart();
          break;
        default:
          return;
      }
      event.preventDefault();
    };
    const onKeyDown = (event: KeyboardEvent) => setKey(event, true);
    const onKeyUp = (event: KeyboardEvent) => setKey(event, false);
    const onMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      controls.pointerX = ((event.clientX - rect.left) / rect.width) * WIDTH;
    };
    const onDown = () => {
      if (state.phase === 'over') restart();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerdown', onDown);

    let frame = 0;
    let last = performance.now();
    const loop = (time: number) => {
      // Cap the step so a background tab doesn't teleport everything.
      const dt = Math.min((time - last) / 1000, 0.05);
      last = time;
      step(state, dt, controls);
      if (state.phase === 'over' && !scoreRecorded) {
        recordScore(mulledWineStall.id, state.score);
        scoreRecorded = true;
      }
      draw(ctx, state, time / 1000);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onDown);
    };
  },
};

export default mulledWineStall;
