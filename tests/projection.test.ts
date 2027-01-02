import * as THREE from 'three';
import { beforeEach, describe, expect, test } from 'vitest';
import { Projection } from '../src/editor/Projection';

const HEIGHT = 800;
const TARGET = new THREE.Vector3(10, 20, 30);

const eye = new THREE.PerspectiveCamera(45, 1.5, 1, 20000);
const projection = new Projection(eye, { clientWidth: 1200, clientHeight: HEIGHT } as HTMLElement);

beforeEach(() => {
  eye.up.set(0, 0, 1);
  // From a corner, where the three axes are seen alike.
  eye.position.copy(TARGET).add(new THREE.Vector3(100, -100, 100));
  eye.lookAt(TARGET);
  projection.follow(TARGET);
});

const lengthOnScreen = (from: THREE.Vector3, axis: number) => {
  const a = projection.toScreen(from);
  const b = projection.toScreen(from.clone().setComponent(axis, from.getComponent(axis) + 10));
  return Math.hypot(b.x - a.x, b.y - a.y);
};
const near = TARGET.clone().add(new THREE.Vector3(40, -40, 40));

describe('without perspective', () => {
  beforeEach(() => projection.setPerspective(false));

  test('an isometric view shows the same length along every axis, near and far', () => {
    const lengths = [0, 1, 2].flatMap((axis) => [lengthOnScreen(TARGET, axis), lengthOnScreen(near, axis)]);
    for (const length of lengths) expect(length).toBeCloseTo(lengths[0], 3);
  });

  test('a pixel covers the same everywhere', () => {
    expect(projection.perPixel(near)).toBe(projection.perPixel(TARGET));
    // Seen from a corner, a length along an axis is shortened to √(2/3) of it.
    expect(lengthOnScreen(near, 0) * projection.perPixel(near)).toBeCloseTo(10 * Math.sqrt(2 / 3), 3);
  });

  test('what is behind the eye is still in the view', () => {
    const behind = eye.position.clone().multiplyScalar(2).sub(TARGET);
    expect(projection.toScreenInFront(behind)).toBeDefined();
  });
});

test('switching keeps the size of what is looked at', () => {
  const perPixel = [true, false].map((isOn) => {
    projection.setPerspective(isOn);
    return projection.perPixel(TARGET);
  });
  expect(perPixel[0]).toBeCloseTo(perPixel[1], 9);
  projection.setPerspective(true);
  expect(lengthOnScreen(near, 0)).toBeGreaterThan(lengthOnScreen(TARGET, 0) * 1.2);
});
