import { Box3, Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { onPlane, planeTurn, profileOf } from './sketch';
import {
  ROTATION_ORDER, type Body, type Box, type Made, type SketchFeature, type SketchPlane, type TransformFeature,
  type Vec3,
} from './types';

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

export const added = (a: Vec3, b: Vec3, sign = 1) => a.map((v, i) => clean(v + sign * b[i])) as Vec3;

/** The box around a body made from sketches, in the coordinates of the first one. */
function boxOf(body: Made, sketch: SketchFeature): Box {
  if (body.kind !== 'extrude') return body.box;
  const { center, size } = profileOf(sketch);
  return {
    center: [...center, ((body.reverse ? -1 : 1) * body.depth) / 2],
    size: [...size, body.depth],
  };
}

const middleFor = (body: Made, sketch: SketchFeature): Vec3 => {
  const [x, y, z] = boxOf(body, sketch).center;
  return onPlane(sketch.plane, [x, y], z);
};

/** A body made from a sketch, where the sketch puts it. */
export function followed(body: Made, sketch: SketchFeature): Made {
  return {
    ...body,
    position: added(middleFor(body, sketch), body.position),
    rotation: toRotation(toQuaternion(body.rotation).multiply(planeTurn(sketch.plane))),
    size: boxOf(body, sketch).size.map((length, i) => clean(length * body.size[i])) as Vec3,
  };
}

/** The opposite: what has to be stored so that the sketch puts the body where `body` is. */
export function unfollowed(body: Made, sketch: SketchFeature): Made {
  // An extrusion made higher is a deeper one; anything else is stretched.
  const made: Made = body.kind === 'extrude' ? { ...body, depth: body.size[2] } : body;
  return {
    ...made,
    position: added(body.position, middleFor(made, sketch), -1),
    rotation: toRotation(toQuaternion(body.rotation).multiply(planeTurn(sketch.plane).invert())),
    size: boxOf(made, sketch).size.map((length, i) => body.size[i] / (length || 1)) as Vec3,
  };
}

/** A plane given in one space, as it is in another. */
export function movedPlane(plane: SketchPlane, matrix: Matrix4): SketchPlane {
  const turned = (direction: Vector3) => direction.transformDirection(matrix).toArray().map(clean) as Vec3;
  return {
    origin: new Vector3(...plane.origin).applyMatrix4(matrix).toArray().map(clean) as Vec3,
    normal: turned(new Vector3(...plane.normal)),
    across: turned(new Vector3(1, 0, 0).applyQuaternion(planeTurn(plane))),
  };
}

/** All the turns of some transforms as one, the first applied first. */
export const turnOf = (transforms: TransformFeature[]): Quaternion =>
  transforms.reduce((turn, t) => turn.premultiply(toQuaternion(t.turn)), new Quaternion());

/** A body where its transforms have taken it. */
export function transformed(body: Body, transforms: TransformFeature[]): Body {
  if (!transforms.length) return body;
  return {
    ...body,
    position: transforms.reduce((position, t) => added(position, t.move), body.position),
    rotation: transforms.some((t) => t.turn.some(Boolean))
      ? toRotation(turnOf(transforms).multiply(toQuaternion(body.rotation)))
      : body.rotation,
  };
}

/** The opposite: how a body has to be made so that its transforms take it where `body` is. */
export function untransformed(body: Body, transforms: TransformFeature[]): Body {
  if (!transforms.length) return body;
  return {
    ...body,
    position: transforms.reduce((position, t) => added(position, t.move, -1), body.position),
    rotation: transforms.some((t) => t.turn.some(Boolean))
      ? toRotation(turnOf(transforms).invert().multiply(toQuaternion(body.rotation)))
      : body.rotation,
  };
}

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
