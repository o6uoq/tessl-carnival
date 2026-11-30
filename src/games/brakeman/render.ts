/** Drawing the ride: plain 2D canvas, drawn as pseudo-3D with the carnival's theme. */
import { canvasFont, theme } from '../../carnival';
import { nodeAt, offset, project, type Camera, type Projected, type TrackNode } from './camera';
import { ENDING_NAMES, PARAMS, rideScore, type RideState } from './physics';
import { SEGMENT_LENGTH, heightAt, smoothSlopeAt } from './track';

const { width: WIDTH, height: HEIGHT } = theme.canvas;
const { colors } = theme;

/** Metres of track drawn ahead, and the most segments drawn a frame. */
const DRAW_AHEAD = 300;
const MAX_SEGMENTS = 100;
const EYE_HEIGHT = 1.6;
const FOCAL = 360;
const MAX_ROLL = (8 * Math.PI) / 180;
/** Where the carnival lies, as a compass heading from the station. */
const CARNIVAL_BEARING = 2.4;

export interface View {
  ride: RideState;
  nodes: readonly TrackNode[];
  demo: boolean;
  reducedMotion: boolean;
  /** Brightness of the lightning, 0 to 1. */
  flash: number;
  muted: boolean;
  /** Seconds since the ride ended, or 0. */
  ended: number;
  /** Seconds since the page started, for animation. */
  clock: number;
}

const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high);

function cameraFor(view: View): Camera {
  const { ride, nodes } = view;
  const node = nodeAt(nodes, ride.s);
  return {
    x: node.x,
    y: node.y,
    z: node.z + EYE_HEIGHT,
    yaw: node.heading,
    pitch: smoothSlopeAt(ride.course, ride.s),
    focal: FOCAL,
    centerX: WIDTH / 2,
    centerY: HEIGHT * 0.42,
  };
}

/** How near the g-forces are to their limits: 0 is fine, 1 is at the limit. */
export function danger(ride: RideState): number {
  const lateral = Math.abs(ride.lateralG) / PARAMS.lateralLimit;
  const vertical = (1 - ride.verticalG) / (1 - PARAMS.verticalLimit);
  return clamp(Math.max(lateral, vertical), 0, 1.2);
}

function drawSky(ctx: CanvasRenderingContext2D, horizon: number, view: View) {
  const sky = ctx.createLinearGradient(0, -100, 0, horizon);
  sky.addColorStop(0, colors.background);
  sky.addColorStop(1, colors.surface);
  ctx.fillStyle = sky;
  ctx.fillRect(-100, -100, WIDTH + 200, horizon + 100);
  ctx.fillStyle = colors.background;
  ctx.fillRect(-100, horizon, WIDTH + 200, HEIGHT - horizon + 100);
  if (view.flash > 0 && !view.reducedMotion) {
    ctx.globalAlpha = 0.45 * view.flash;
    ctx.fillStyle = colors.muted;
    ctx.fillRect(-100, -100, WIDTH + 200, HEIGHT + 200);
    ctx.globalAlpha = 1;
  }
}

/** The carnival far below on the horizon: lights and a Ferris wheel that slide in a curve. */
function drawCarnival(ctx: CanvasRenderingContext2D, horizon: number, camera: Camera, view: View) {
  let bearing = CARNIVAL_BEARING - camera.yaw;
  bearing = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  if (Math.abs(bearing) > 1.2) return;
  const x = WIDTH / 2 + Math.tan(bearing) * FOCAL;
  // Higher up, the carnival sits further below the horizon.
  const drop = 10 + heightAt(view.ride.course, view.ride.s) * 0.6;
  const base = horizon + drop;
  const lights = [colors.accent, colors.stripeA, colors.stripeB, colors.water];
  for (let i = 0; i < 36; i++) {
    const lx = x + Math.sin(i * 12.9898) * 120;
    const ly = base + Math.abs(Math.sin(i * 78.233)) * 14;
    ctx.globalAlpha = 0.5 + 0.5 * Math.sin(view.clock * 3 + i);
    ctx.fillStyle = lights[i % lights.length];
    ctx.fillRect(lx, ly, 2, 2);
  }
  ctx.globalAlpha = 0.8;
  ctx.strokeStyle = colors.muted;
  ctx.lineWidth = 1;
  const wheelX = x + 40;
  const radius = 22;
  const wheelY = base - radius + 6;
  ctx.beginPath();
  ctx.arc(wheelX, wheelY, radius, 0, Math.PI * 2);
  for (let k = 0; k < 8; k++) {
    const angle = (k / 8) * Math.PI * 2 + view.clock * 0.2;
    ctx.moveTo(wheelX, wheelY);
    ctx.lineTo(wheelX + Math.cos(angle) * radius, wheelY + Math.sin(angle) * radius);
  }
  ctx.moveTo(wheelX - 10, wheelY + radius + 4);
  ctx.lineTo(wheelX, wheelY);
  ctx.lineTo(wheelX + 10, wheelY + radius + 4);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

interface Slice {
  left: Projected;
  right: Projected;
  railLeft: Projected;
  railRight: Projected;
  handLeft?: Projected;
  handRight?: Projected;
  ground?: Projected;
  distance: number;
  bulb: boolean;
}

function drawTrack(ctx: CanvasRenderingContext2D, camera: Camera, view: View) {
  const { ride, nodes } = view;
  const first = Math.floor(ride.s / SEGMENT_LENGTH) + 1;
  const count = Math.min(Math.ceil(DRAW_AHEAD / SEGMENT_LENGTH), MAX_SEGMENTS);
  const last = Math.min(first + count, nodes.length - 1);
  const lightning = view.flash > 0 && !view.reducedMotion ? view.flash : 0;
  // Rain cuts how far the player can see: 300 m when dry, 120 m at full storm.
  const visibility = 300 - 180 * ride.storm + 180 * ride.storm * lightning;

  const slices: (Slice | undefined)[] = [];
  for (let i = first; i <= last; i++) {
    const node = nodes[i];
    const left = project(offset(node, -1.1), camera);
    const right = project(offset(node, 1.1), camera);
    const railLeft = project(offset(node, -0.6, 0.15), camera);
    const railRight = project(offset(node, 0.6, 0.15), camera);
    if (!left || !right || !railLeft || !railRight) {
      slices.push(undefined);
      continue;
    }
    slices.push({
      left,
      right,
      railLeft,
      railRight,
      handLeft: project(offset(node, -1.5, 1), camera),
      handRight: project(offset(node, 1.5, 1), camera),
      ground: i % 2 === 0 ? project({ x: node.x, y: node.y, z: 0 }, camera) : undefined,
      distance: (i - first) * SEGMENT_LENGTH,
      bulb: i % 2 === 0,
    });
  }

  for (let k = slices.length - 1; k >= 0; k--) {
    const slice = slices[k];
    if (!slice) continue;
    const fog = clamp(1 - slice.distance / visibility, 0, 1);
    if (fog <= 0) continue;
    const next = slices[k + 1];
    const width = Math.max(slice.left.scale * 0.12, 0.5);

    // Trestle posts down to the ground.
    if (slice.ground) {
      ctx.globalAlpha = fog * 0.6;
      ctx.strokeStyle = colors.wood;
      ctx.lineWidth = Math.max(slice.left.scale * 0.2, 0.5);
      ctx.beginPath();
      ctx.moveTo(slice.left.x, slice.left.y);
      ctx.lineTo(slice.ground.x - slice.left.scale * 0.8, slice.ground.y);
      ctx.moveTo(slice.right.x, slice.right.y);
      ctx.lineTo(slice.ground.x + slice.left.scale * 0.8, slice.ground.y);
      ctx.stroke();
    }

    // A sleeper.
    ctx.globalAlpha = fog;
    ctx.strokeStyle = colors.wood;
    ctx.lineWidth = Math.max(slice.left.scale * 0.25, 0.5);
    ctx.beginPath();
    ctx.moveTo(slice.left.x, slice.left.y);
    ctx.lineTo(slice.right.x, slice.right.y);
    ctx.stroke();

    if (next) {
      // The two rails.
      ctx.strokeStyle = colors.muted;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(slice.railLeft.x, slice.railLeft.y);
      ctx.lineTo(next.railLeft.x, next.railLeft.y);
      ctx.moveTo(slice.railRight.x, slice.railRight.y);
      ctx.lineTo(next.railRight.x, next.railRight.y);
      ctx.stroke();

      // The handrails.
      ctx.strokeStyle = colors.wood;
      ctx.lineWidth = Math.max(width * 0.8, 0.5);
      ctx.beginPath();
      if (slice.handLeft && next.handLeft) {
        ctx.moveTo(slice.handLeft.x, slice.handLeft.y);
        ctx.lineTo(next.handLeft.x, next.handLeft.y);
      }
      if (slice.handRight && next.handRight) {
        ctx.moveTo(slice.handRight.x, slice.handRight.y);
        ctx.lineTo(next.handRight.x, next.handRight.y);
      }
      ctx.stroke();
    }

    // A light bulb on each handrail every 6 m.
    if (slice.bulb) {
      ctx.fillStyle = colors.accent;
      for (const hand of [slice.handLeft, slice.handRight]) {
        if (!hand) continue;
        const radius = clamp(hand.scale * 0.12, 0.8, 9);
        ctx.globalAlpha = fog * 0.25;
        ctx.beginPath();
        ctx.arc(hand.x, hand.y, radius * 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = fog;
        ctx.beginPath();
        ctx.arc(hand.x, hand.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

function drawRain(ctx: CanvasRenderingContext2D, view: View, roll: number) {
  const { ride } = view;
  if (ride.storm <= 0.02) return;
  const drops = Math.round(90 * ride.storm);
  const length = 8 + ride.v * 1.6;
  const slant = -roll * 2 + 0.15;
  ctx.strokeStyle = colors.water;
  ctx.lineWidth = 1;
  ctx.globalAlpha = 0.35 * ride.storm;
  ctx.beginPath();
  for (let i = 0; i < drops; i++) {
    const seed = i * 97.13;
    const fall = (view.clock * (500 + (i % 7) * 40) + seed * 13) % (HEIGHT + length);
    const x = (Math.sin(seed) * 0.5 + 0.5) * (WIDTH + 100) - 50;
    const y = fall - length;
    ctx.moveTo(x, y);
    ctx.lineTo(x + slant * length, y + length);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawCar(ctx: CanvasRenderingContext2D, view: View) {
  const { ride } = view;
  // Sparks from the wheels while braking.
  if (ride.braking && ride.v > 1 && !ride.ending) {
    const sparks = Math.min(4 + ride.v, 24);
    for (let i = 0; i < sparks; i++) {
      const side = i % 2 ? 1 : -1;
      const t = (view.clock * 7 + i * 0.37) % 1;
      const x = WIDTH / 2 + side * (230 + t * 90 + Math.sin(i * 7 + view.clock * 40) * 20);
      const y = HEIGHT - 40 - t * 70 + Math.cos(i * 3 + view.clock * 30) * 10;
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = i % 3 ? colors.accent : colors.stripeB;
      ctx.fillRect(x, y, 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  // The front of the car.
  ctx.fillStyle = colors.wood;
  ctx.beginPath();
  ctx.moveTo(60, HEIGHT);
  ctx.lineTo(150, HEIGHT - 60);
  ctx.lineTo(WIDTH - 150, HEIGHT - 60);
  ctx.lineTo(WIDTH - 60, HEIGHT);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = colors.stripeA;
  ctx.fillRect(150, HEIGHT - 64, WIDTH - 300, 8);
  ctx.fillStyle = colors.accent;
  for (let x = 170; x < WIDTH - 160; x += 40) ctx.fillRect(x, HEIGHT - 62, 6, 4);

  // The brake lever: pulled back while braking, glowing as the brake heats up.
  const pivot = { x: WIDTH / 2 + 150, y: HEIGHT - 20 };
  const angle = ride.braking ? -0.25 : -0.85;
  const tip = { x: pivot.x + Math.cos(angle) * 90, y: pivot.y + Math.sin(angle) * 90 };
  ctx.strokeStyle = colors.muted;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pivot.x, pivot.y);
  ctx.lineTo(tip.x, tip.y);
  ctx.stroke();
  ctx.lineCap = 'butt';
  if (ride.heat > 0.02) {
    const glow = ctx.createRadialGradient(tip.x, tip.y, 2, tip.x, tip.y, 30);
    glow.addColorStop(0, colors.danger);
    glow.addColorStop(1, colors.background);
    ctx.globalAlpha = ride.heat * 0.8;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = ride.heat > 0.7 ? colors.danger : colors.stripeA;
  ctx.beginPath();
  ctx.arc(tip.x, tip.y, 10, 0, Math.PI * 2);
  ctx.fill();
}

/** A dark vignette that closes in as a g-force nears its limit. */
function drawVignette(ctx: CanvasRenderingContext2D, amount: number) {
  if (amount <= 0) return;
  ctx.fillStyle = colors.background;
  for (let k = 0; k < 5; k++) {
    const inset = 1 - amount * (0.25 + k * 0.08);
    ctx.globalAlpha = 0.2 * amount;
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, HEIGHT);
    ctx.ellipse(
      WIDTH / 2,
      HEIGHT / 2,
      (WIDTH / 1.4) * inset,
      (HEIGHT / 1.4) * inset,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill('evenodd');
  }
  ctx.globalAlpha = 1;
}

function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  align: CanvasTextAlign = 'left',
) {
  ctx.textAlign = align;
  ctx.fillText(text, x, y);
}

function drawGauge(
  ctx: CanvasRenderingContext2D,
  name: string,
  value: number,
  range: [number, number],
  danger: [number, number][],
  x: number,
  y: number,
  w: number,
) {
  const [low, high] = range;
  const at = (g: number) => x + ((clamp(g, low, high) - low) / (high - low)) * w;
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = colors.surface;
  ctx.fillRect(x, y, w, 10);
  ctx.fillStyle = colors.danger;
  for (const [from, to] of danger) ctx.fillRect(at(from), y, at(to) - at(from), 10);
  ctx.globalAlpha = 1;
  ctx.fillStyle = colors.text;
  ctx.fillRect(at(value) - 2, y - 3, 4, 16);
  ctx.font = canvasFont('small');
  label(ctx, `${name} ${value.toFixed(1)} g`, x, y - 6);
}

/** A small side view of the whole course, with a dot for the train. */
function drawProfile(
  ctx: CanvasRenderingContext2D,
  view: View,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const { course, s } = view.ride;
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = colors.surface;
  ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
  ctx.globalAlpha = 1;
  const top = 36;
  ctx.strokeStyle = colors.muted;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) {
    const at = (i / 60) * course.length;
    const px = x + (i / 60) * w;
    const py = y + h - (heightAt(course, at) / top) * h;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.fillStyle = colors.accent;
  ctx.beginPath();
  ctx.arc(x + (s / course.length) * w, y + h - (heightAt(course, s) / top) * h, 3, 0, Math.PI * 2);
  ctx.fill();
}

function drawHud(ctx: CanvasRenderingContext2D, view: View) {
  const { ride } = view;
  const score = rideScore(ride);
  ctx.fillStyle = colors.text;
  ctx.font = canvasFont('title', 'bold');
  label(ctx, `${Math.round(ride.v * 3.6)}`, 20, 44);
  ctx.font = canvasFont('small');
  label(ctx, 'km/h', 20, 62);

  ctx.font = canvasFont('body', 'bold');
  label(ctx, `${score.total}`, WIDTH - 20, 34, 'right');
  ctx.font = canvasFont('small');
  ctx.fillStyle = ride.score.multiplier >= 3 ? colors.accent : colors.text;
  label(ctx, `Thrill x${ride.score.multiplier.toFixed(2)}`, WIDTH - 20, 54, 'right');
  ctx.fillStyle = colors.muted;
  if (view.muted) label(ctx, 'Sound off (M)', WIDTH - 20, 72, 'right');

  drawProfile(ctx, view, WIDTH / 2 - 110, 14, 220, 36);

  drawGauge(
    ctx,
    'Lateral',
    ride.lateralG,
    [-2, 2],
    [
      [-2, -1.6],
      [1.6, 2],
    ],
    20,
    100,
    150,
  );
  drawGauge(ctx, 'Vertical', ride.verticalG, [-1, 4], [[-1, -0.25]], 20, 142, 150);

  ctx.font = canvasFont('small');
  ctx.fillStyle = colors.text;
  label(ctx, 'Brake heat', WIDTH - 170, 94);
  ctx.globalAlpha = 0.75;
  ctx.fillStyle = colors.surface;
  ctx.fillRect(WIDTH - 170, 100, 150, 10);
  ctx.globalAlpha = 1;
  ctx.fillStyle = ride.heat > 0.7 ? colors.danger : colors.accent;
  ctx.fillRect(WIDTH - 170, 100, 150 * ride.heat, 10);
  ctx.fillStyle = colors.danger;
  ctx.fillRect(WIDTH - 170 + 150 * 0.7, 98, 2, 14);
}

function drawDemo(ctx: CanvasRenderingContext2D) {
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = colors.background;
  ctx.fillRect(WIDTH / 2 - 230, HEIGHT / 2 - 70, 460, 120);
  ctx.globalAlpha = 1;
  ctx.fillStyle = colors.accent;
  ctx.font = canvasFont('title', 'bold');
  label(ctx, 'Press Space to ride', WIDTH / 2, HEIGHT / 2 - 25, 'center');
  ctx.fillStyle = colors.text;
  ctx.font = canvasFont('small');
  label(
    ctx,
    'Demo ride. Hold Space, ↓ or the mouse to brake. ← → to lean. M mutes.',
    WIDTH / 2,
    HEIGHT / 2 + 5,
    'center',
  );
  ctx.fillStyle = colors.muted;
  label(
    ctx,
    'No computer, no upstop wheels: just you and the brake lever.',
    WIDTH / 2,
    HEIGHT / 2 + 28,
    'center',
  );
}

function drawEnd(ctx: CanvasRenderingContext2D, view: View) {
  const { ride } = view;
  const fade = clamp(view.ended / 1.2, 0, 1);
  ctx.globalAlpha = 0.88 * fade;
  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.globalAlpha = 1;
  if (view.ended < 0.8 || !ride.ending) return;
  const score = rideScore(ride);
  const cx = WIDTH / 2;
  ctx.fillStyle = ride.ending === 'complete' ? colors.accent : colors.danger;
  ctx.font = canvasFont('title', 'bold');
  label(ctx, ENDING_NAMES[ride.ending], cx, 120, 'center');
  ctx.fillStyle = colors.text;
  ctx.font = canvasFont('body', 'bold');
  label(ctx, `Score ${score.total}`, cx, 165, 'center');
  ctx.font = canvasFont('body');
  const rows: [string, number][] = [
    ['Distance', score.distance],
    ['Airtime', score.airtime],
    ['On the edge', score.edge],
    ['Station stop', score.station],
  ];
  rows.forEach(([name, points], i) => {
    ctx.fillStyle = colors.muted;
    label(ctx, name, cx - 120, 215 + i * 30);
    ctx.fillStyle = colors.text;
    label(ctx, `${points}`, cx + 120, 215 + i * 30, 'right');
  });
  if (view.demo) return;
  ctx.fillStyle = colors.accent;
  ctx.font = canvasFont('small');
  label(ctx, 'Space, Enter or a click for a new ride on a new course', cx, 360, 'center');
}

/** Draws one frame of the ride. */
export function draw(ctx: CanvasRenderingContext2D, view: View) {
  const { ride, reducedMotion } = view;
  ctx.save();
  ctx.clearRect(0, 0, WIDTH, HEIGHT);

  let roll = 0;
  let shake = { x: 0, y: 0 };
  if (!reducedMotion) {
    roll = clamp(-ride.lateralG * 0.06 + ride.lean * 0.04, -MAX_ROLL, MAX_ROLL);
    if (ride.ending && ride.ending !== 'complete') roll += clamp(view.ended, 0, 1) * 0.3;
    const amount = ride.ending ? 0 : ride.v / 12 + Math.max(0, danger(ride) - 0.5) * 6;
    shake = {
      x: Math.sin(view.clock * 61) * amount,
      y: Math.cos(view.clock * 47) * amount,
    };
  }

  const camera = cameraFor(view);
  ctx.translate(WIDTH / 2 + shake.x, HEIGHT / 2 + shake.y);
  ctx.rotate(roll);
  ctx.translate(-WIDTH / 2, -HEIGHT / 2);
  const horizon = camera.centerY + Math.tan(camera.pitch) * FOCAL;
  drawSky(ctx, horizon, view);
  drawCarnival(ctx, horizon, camera, view);
  drawTrack(ctx, camera, view);
  ctx.restore();

  drawRain(ctx, view, roll);
  drawCar(ctx, view);
  drawVignette(ctx, ride.ending ? 0 : clamp((danger(ride) - 0.6) / 0.4, 0, 1));
  drawHud(ctx, view);
  if (view.demo && !ride.ending) drawDemo(ctx);
  if (ride.ending) drawEnd(ctx, view);
}
