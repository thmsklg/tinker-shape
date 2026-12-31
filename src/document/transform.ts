import { Box3, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { ROTATION_ORDER, type Body, type Vec3 } from './types';

export const toQuaternion = (rotation: Vec3): Quaternion =>
  new Quaternion().setFromEuler(
    new Euler(
      MathUtils.degToRad(rotation[0]),
      MathUtils.degToRad(rotation[1]),
      MathUtils.degToRad(rotation[2]),
      ROTATION_ORDER,
    ),
  );

/** Trims floating point noise so the inspector shows 90 rather than 89.99999. */
export const clean = (value: number): number => Math.round(value * 1e4) / 1e4 || 0;

export const toRotation = (quaternion: Quaternion): Vec3 => {
  const e = new Euler().setFromQuaternion(quaternion, ROTATION_ORDER);
  return [e.x, e.y, e.z].map((r) => clean(MathUtils.radToDeg(r))) as Vec3;
};

/** Placement only: geometry is already built at the body's size. */
export const bodyMatrix = (body: Pick<Body, 'position' | 'rotation'>): Matrix4 =>
  new Matrix4().compose(
    new Vector3(...body.position),
    toQuaternion(body.rotation),
    new Vector3(1, 1, 1),
  );

export function boundsOf(positions: ArrayLike<number>, matrix?: Matrix4): Box3 {
  const box = new Box3();
  const point = new Vector3();
  for (let i = 0; i < positions.length; i += 3) {
    point.set(positions[i], positions[i + 1], positions[i + 2]);
    if (matrix) point.applyMatrix4(matrix);
    box.expandByPoint(point);
  }
  return box;
}
