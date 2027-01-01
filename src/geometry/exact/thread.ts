import type { OcctKernel, ThreadGroove } from 'occt-wasm';
import { threadDiameter, threadProblem, type ThreadedBody } from '../../document/threads';
import type { Vec3 } from '../../document/types';
import { nameByPlace } from './primitives';
import { cut, exact, flip, point, stretch, type ExactSolid } from './solid';

/**
 * Screw threads with the ISO metric profile: sides at 60 degrees, an eighth of the pitch flat at the
 * outside and a quarter at the inside. In the middle of its height the crest points along +X, so a
 * rod and a nut in the same place fit into each other.
 */

/** Depth compared to the pitch. */
const DEPTH = 0.5413;
/** What a coarse thread on a thin rod leaves of it: no deeper than this part of the diameter. */
const DEEPEST = 0.4;
/** Half the width of the flat parts, compared to the pitch. */
const OUTSIDE = 1 / 16;
const INSIDE = 1 / 8;
/** How closely the groove follows the true curve (mm). */
const TOLERANCE = 1e-4;
/** Ends narrow over at most this part of the length. */
const LONGEST_END = 1 / 3;
/** How far tools reach past what they cut (mm). */
const PAST = 1;
const PARTS = ['outside', 'lower', 'inside', 'upper'];
const AXIS = point([0, 0, 1]);

interface Sizes {
  radius: number;
  depth: number;
  /** Height over which the ends narrow. */
  end: number;
  height: number;
}

function sizesOf(body: ThreadedBody): Sizes {
  const diameter = threadDiameter(body);
  const height = body.size[2];
  const depth = Math.min(DEPTH * body.pitch, DEEPEST * diameter);
  return { radius: diameter / 2, depth, height, end: body.chamfer ? Math.min(depth, height * LONGEST_END) : 0 };
}

/** A solid turned around the axis from its outline, given as distance from the axis and height. */
function turnedSolid(kernel: OcctKernel, id: string, outline: [number, number][], spots: Record<string, number>) {
  const corners = outline.map(([x, z]) => point([x, 0, z]));
  const edges = corners.map((from, i) => kernel.makeLineEdge(from, corners[(i + 1) % corners.length]));
  const shape = kernel.revolve(kernel.makeFace(kernel.makeWire(edges)), { point: point([0, 0, 0]), direction: AXIS }, 2 * Math.PI);
  const places = Object.entries(spots).map(([name, z]): [string, Vec3] => [name, [0, 0, z]]);
  return nameByPlace(kernel, shape, id, Object.fromEntries(places));
}

/** What a thread takes away, all along the height. */
function groove(kernel: OcctKernel, body: ThreadedBody, shape: Omit<ThreadGroove, 'pitch' | 'length' | 'tolerance'>): ExactSolid {
  const length = body.size[2];
  const solid = kernel.threadGroove(point([0, 0, -length / 2]), AXIS, { pitch: body.pitch, length, tolerance: TOLERANCE, ...shape });
  const count = kernel.subShapeCount(solid, 'face');
  const ends = count - 2;
  const names = Array.from({ length: count }, (_, i) => [`${body.id}/${i < ends ? PARTS[i % PARTS.length] : 'end'}`]);
  return exact(solid, names);
}

/** The kernel only makes right-handed threads; the other kind is the same in a mirror. */
const handed = (kernel: OcctKernel, body: ThreadedBody, solid: ExactSolid) =>
  body.leftHand ? flip(kernel, solid, 1) : solid;

export function threadedRod(kernel: OcctKernel, body: Extract<ThreadedBody, { kind: 'thread' }>): ExactSolid {
  const { radius, depth, height, end } = sizesOf(body);
  const half = height / 2;
  // A hole keeps its full width to the ends, or a rod could not be turned into it.
  const narrow = body.hole ? 0 : end;
  const outline: [number, number][] = narrow
    ? [[0, -half], [radius - narrow, -half], [radius, narrow - half], [radius, half - narrow], [radius - narrow, half], [0, half]]
    : [[0, -half], [radius, -half], [radius, half], [0, half]];
  const blank = turnedSolid(kernel, body.id, outline, {
    bottom: -half, top: half, side: 0, ...(narrow && { low: narrow / 2 - half, high: half - narrow / 2 }),
  });
  const [width, depthwise] = body.size;
  const solid = threadProblem(body)
    ? blank
    : cut(kernel, blank, [
        groove(kernel, body, {
          coverRadius: radius, rootRadius: radius - depth,
          coverHalfWidth: body.pitch * (1 / 2 - OUTSIDE), rootHalfWidth: body.pitch * INSIDE,
          phase: half + body.pitch / 2,
        }),
      ]);
  return stretch(kernel, handed(kernel, body, solid), [1, depthwise / width, 1]);
}

/** Cuts a thread through a body that is centred on the origin. */
export function threadedHole(kernel: OcctKernel, blank: ExactSolid, body: Extract<ThreadedBody, { kind: 'nut' }>): ExactSolid {
  const { radius, depth, height, end } = sizesOf(body);
  const half = height / 2;
  const inner = radius - depth;
  const wide = inner + end;
  const bore = end
    ? turnedSolid(
        kernel, `${body.id}/bore`,
        [[0, -half - PAST], [wide + PAST, -half - PAST], [inner, end - half], [inner, half - end], [wide + PAST, half + PAST], [0, half + PAST]],
        { bottom: -half - PAST, top: half + PAST, side: 0, low: -half, high: half },
      )
    : turnedSolid(kernel, `${body.id}/bore`, [[0, -half - PAST], [inner, -half - PAST], [inner, half + PAST], [0, half + PAST]], {
        bottom: -half - PAST, top: half + PAST, side: 0,
      });
  const thread = groove(kernel, body, {
    coverRadius: inner, rootRadius: radius,
    coverHalfWidth: body.pitch * (1 / 2 - INSIDE), rootHalfWidth: body.pitch * OUTSIDE,
    phase: half,
  });
  return cut(kernel, cut(kernel, blank, [bore]), [handed(kernel, body, thread)]);
}
