import { describe, expect, test } from 'vitest';
import { toQuaternion } from '../src/document/transform';
import { areaBetween, touches, type Point } from '../src/editor/area';
import { angleAbout, steppedAngle, turnAbout } from '../src/editor/RotationRings';

const at = (x: number, y: number): Point => ({ x, y });

describe('selecting an area', () => {
  const area = areaBetween(at(30, 20), at(10, 10));
  const cases: [string, [Point, Point, Point], boolean][] = [
    ['inside it', [at(15, 12), at(20, 12), at(15, 18)], true],
    ['all around it', [at(-100, -100), at(200, -100), at(0, 300)], true],
    ['crossing it without a corner inside', [at(0, 14), at(50, 14), at(50, 16)], true],
    ['beside it', [at(40, 10), at(50, 10), at(40, 20)], false],
    ['past its corner, though their boxes overlap', [at(25, 40), at(50, 15), at(50, 40)], false],
    ['crossing it seen edge-on', [at(0, 15), at(50, 15), at(25, 15)], true],
    ['past its corner seen edge-on', [at(0, 15), at(15, 0), at(7.5, 7.5)], false],
  ];
  test.each(cases)('a triangle %s', (_, triangle, isTouched) => {
    expect(touches(area, triangle)).toBe(isTouched);
    expect(touches(area, [triangle[2], triangle[1], triangle[0]])).toBe(isTouched);
  });
});

describe('turning with rings', () => {
  test.each([0, 1, 2] as const)('shows the rotation of a shape turned about one axis (%i)', (axis) => {
    for (const degrees of [-170, -90, 0, 37, 90, 180]) {
      const rotation: [number, number, number] = [0, 0, 0];
      rotation[axis] = degrees;
      expect(angleAbout(axis, toQuaternion(rotation))).toBeCloseTo(degrees, 3);
    }
  });

  test('changes by just as much as the shape is turned, however it stands', () => {
    const tilted = toQuaternion([20, 35, 50]);
    for (const axis of [0, 1, 2] as const) {
      const before = angleAbout(axis, tilted);
      expect(angleAbout(axis, turnAbout(axis, 25).multiply(tilted))).toBeCloseTo(before + 25, 3);
    }
  });

  test('goes in the chosen steps on the ring, and by single degrees further out', () => {
    expect(steppedAngle(37.4, 75, 15)).toBe(30);
    expect(steppedAngle(37.4, 105, 15)).toBe(37);
    expect(steppedAngle(37.4, 75, 0)).toBe(37.4);
  });
});
