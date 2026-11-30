/** The track in 3D, and the projection onto the screen. Plain functions: no canvas. */
import { SEGMENT_LENGTH, type Course } from './track';

/** A point in the world, in metres: x east, y north, z up. */
export interface Point3 {
  x: number;
  y: number;
  z: number;
}

export interface Camera extends Point3 {
  /** Heading in radians: 0 looks north (+y), positive turns right. */
  yaw: number;
  /** Radians: positive looks up. */
  pitch: number;
  /** Pixels from the eye to the screen. */
  focal: number;
  centerX: number;
  centerY: number;
}

export interface Projected {
  x: number;
  y: number;
  /** Pixels per metre at this distance. */
  scale: number;
  /** Distance ahead of the camera, m. */
  depth: number;
}

/** Points nearer than this are behind the camera for drawing. */
export const NEAR = 0.5;

/** The screen position and scale of `point`, or nothing when it is behind the camera. */
export function project(point: Point3, camera: Camera): Projected | undefined {
  const dx = point.x - camera.x;
  const dy = point.y - camera.y;
  const dz = point.z - camera.z;
  const cosYaw = Math.cos(camera.yaw);
  const sinYaw = Math.sin(camera.yaw);
  const right = dx * cosYaw - dy * sinYaw;
  const forward = dx * sinYaw + dy * cosYaw;
  const cosPitch = Math.cos(camera.pitch);
  const sinPitch = Math.sin(camera.pitch);
  const depth = forward * cosPitch + dz * sinPitch;
  const up = dz * cosPitch - forward * sinPitch;
  if (depth < NEAR) return undefined;
  const scale = camera.focal / depth;
  return { x: camera.centerX + right * scale, y: camera.centerY - up * scale, scale, depth };
}

export interface TrackNode extends Point3 {
  heading: number;
}

/** The track's centre line in the world: one node at the start of every segment, and one at the end. */
export function trackNodes(course: Course): TrackNode[] {
  const nodes: TrackNode[] = [];
  let x = 0;
  let y = 0;
  let heading = 0;
  course.segments.forEach((segment, i) => {
    nodes.push({ x, y, z: segment.height, heading });
    const turn = segment.curve * SEGMENT_LENGTH;
    const middle = heading + turn / 2;
    const run = SEGMENT_LENGTH * Math.cos(course.slopes[i]);
    x += run * Math.sin(middle);
    y += run * Math.cos(middle);
    heading += turn;
  });
  const last = course.segments[course.segments.length - 1];
  nodes.push({ x, y, z: last.height, heading });
  return nodes;
}

/** The node at `s`, eased between the nodes either side. */
export function nodeAt(nodes: readonly TrackNode[], s: number): TrackNode {
  const at = Math.min(Math.max(s / SEGMENT_LENGTH, 0), nodes.length - 1);
  const i = Math.min(Math.floor(at), nodes.length - 2);
  const t = at - i;
  const a = nodes[i];
  const b = nodes[i + 1];
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    z: a.z + (b.z - a.z) * t,
    heading: a.heading + (b.heading - a.heading) * t,
  };
}

/** A point `side` metres to the right of the track and `up` metres above it. */
export function offset(node: TrackNode, side: number, up = 0): Point3 {
  return {
    x: node.x + Math.cos(node.heading) * side,
    y: node.y - Math.sin(node.heading) * side,
    z: node.z + up,
  };
}
