import type { Body, EdgeRef, FaceRef } from './types';

/** Kept between two rounded edges, so neither runs into the other. */
const CLEARANCE = 0.01;

/** Shapes without edges, and those whose many small ones cannot all be rounded at once. */
const KEEP_EDGES: Body['kind'][] = ['sphere', 'torus', 'thread', 'nut', 'gear'];

export const canRoundEdges = (body: Body): boolean => !KEEP_EDGES.includes(body.kind);

/** Radius of a circle that fits into a regular polygon stretched to this size, or a little less. */
const insidePolygon = (width: number, depth: number, sides: number) =>
  (Math.min(width, depth) / 2) * Math.cos(Math.PI / sides);

/** Largest radius for the corners of a star with tips at 1, so that those at both ends of a side do not meet. */
function besideTips(points: number, innerRatio: number): number {
  const step = Math.PI / points;
  const [x, y] = [1 - innerRatio * Math.cos(step), innerRatio * Math.sin(step)];
  const atTip = Math.atan2(y, x);
  // A rounded corner takes up its radius divided by the tangent of half the corner's angle.
  return Math.hypot(x, y) / (1 / Math.tan(atTip) + Math.abs(1 / Math.tan(atTip + step)));
}

/** Radius of the largest ball there is room for, or of a smaller one where corners are in the way. */
function room(body: Body): number {
  const [width, depth, height] = body.size;
  switch (body.kind) {
    case 'ring':
      return Math.min(body.thickness, height) / 2;
    case 'polygon':
      return Math.min(height / 2, insidePolygon(width, depth, body.sides));
    case 'triangle':
      return Math.min(height / 2, (width * depth) / (width + 2 * Math.hypot(width / 2, depth)));
    case 'pyramid': {
      const base = insidePolygon(width, depth, body.sides);
      return (base * height) / (base + Math.hypot(base, height));
    }
    case 'star':
      return Math.min(height / 2, (Math.min(width, depth) / 2) * besideTips(body.points, body.innerRatio));
    default:
      return Math.min(width, depth, height) / 2;
  }
}

/** The largest rounding there can be room for on every edge of the body. */
export const maxEdgeAmount = (body: Body): number => Math.max(0, room(body) - CLEARANCE);

const nameOf = ({ faces, at }: EdgeRef) => JSON.stringify([faces, at]);

export const sameEdge = (a: EdgeRef, b: EdgeRef): boolean => nameOf(a) === nameOf(b);

export const sameFace = (a: FaceRef, b: FaceRef): boolean => JSON.stringify(a) === JSON.stringify(b);
