import type { Body, EdgeRef } from './types';

/** Kept between two rounded edges, so neither runs into the other. */
const CLEARANCE = 0.01;

/** The largest rounding there can be room for on every edge of the body. */
export function maxEdgeAmount(body: Body): number {
  const [width, depth, height] = body.size;
  const room =
    body.kind === 'ring'
      ? Math.min(body.thickness, height)
      : Math.min(width, depth, height);
  return Math.max(0, room / 2 - CLEARANCE);
}

const nameOf = ({ faces, at }: EdgeRef) => JSON.stringify([faces, at]);

export const sameEdge = (a: EdgeRef, b: EdgeRef): boolean => nameOf(a) === nameOf(b);
