import { describe, expect, it } from 'vitest';
import { offset, project, trackNodes, type Camera } from './camera';
import { courseFromSegments } from './track';

const camera: Camera = {
  x: 0,
  y: 0,
  z: 10,
  yaw: 0,
  pitch: 0,
  focal: 400,
  centerX: 400,
  centerY: 250,
};

describe('projection', () => {
  it('draws a point further away smaller and nearer the horizon', () => {
    const near = project({ x: 2, y: 10, z: 0 }, camera)!;
    const far = project({ x: 2, y: 100, z: 0 }, camera)!;
    expect(far.scale).toBeLessThan(near.scale);
    expect(Math.abs(far.y - camera.centerY)).toBeLessThan(Math.abs(near.y - camera.centerY));
    expect(Math.abs(far.x - camera.centerX)).toBeLessThan(Math.abs(near.x - camera.centerX));
  });

  it('does not draw a point behind the camera', () => {
    expect(project({ x: 0, y: -5, z: 10 }, camera)).toBeUndefined();
    expect(project({ x: 0, y: 0.1, z: 10 }, camera)).toBeUndefined();
  });

  it('puts a point straight ahead in the middle, and turns with the yaw', () => {
    const ahead = project({ x: 0, y: 50, z: 10 }, camera)!;
    expect(ahead.x).toBeCloseTo(400);
    expect(ahead.y).toBeCloseTo(250);
    const turned = project({ x: 50, y: 0, z: 10 }, { ...camera, yaw: Math.PI / 2 })!;
    expect(turned.x).toBeCloseTo(400);
    expect(project({ x: 0, y: 50, z: 10 }, { ...camera, yaw: Math.PI / 2 })).toBeUndefined();
  });

  it('moves the scene down when the camera pitches up', () => {
    const level = project({ x: 0, y: 50, z: 10 }, camera)!;
    const up = project({ x: 0, y: 50, z: 10 }, { ...camera, pitch: 0.2 })!;
    expect(up.y).toBeGreaterThan(level.y);
  });
});

describe('track nodes', () => {
  it('turns right on a right curve and climbs with the heights', () => {
    const segments = Array.from({ length: 30 }, (_, i) => ({
      height: i,
      curve: 0.02,
      kind: 'track' as const,
    }));
    const nodes = trackNodes(courseFromSegments(segments));
    expect(nodes).toHaveLength(31);
    expect(nodes[30].x).toBeGreaterThan(0);
    expect(nodes[30].heading).toBeCloseTo(0.02 * 90);
    expect(nodes[29].z).toBe(29);
    expect(offset(nodes[0], 1).x).toBeCloseTo(1);
  });
});
