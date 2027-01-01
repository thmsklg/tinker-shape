import { TransitionMode, type OcctKernel, type ShapeHandle } from 'occt-wasm';
import { Matrix4, Vector3 } from 'three';
import type { Recipe, Section } from '../../document/features';
import { middleOf, type Drawn, type Loop } from '../../document/sketch';
import type { Made, Vec2, Vec3 } from '../../document/types';
import { cut, exact, fuse, named, point, stretch, vector, withHistory, type ExactSolid } from './solid';

/**
 * Solids made from sketches, in the coordinates of the first one. Every side is named after the
 * curve it came from, so an edge keeps its name however the sketch changes around it.
 */

/** How far apart things may lie and still be the same (mm). */
const SAME = 1e-3;
const FULL_TURN = 360;
/** How closely the sides of a loft and a sweep are worked out (mm). */
const TOLERANCE = 1e-4;

type Region = Section['profile']['regions'][number];

const places = (matrix?: number[]) => {
  const m = matrix && new Matrix4().fromArray(matrix);
  return ([x, y]: Vec2) => {
    const at = new Vector3(x, y, 0);
    return point((m ? at.applyMatrix4(m) : at).toArray() as Vec3);
  };
};

/** Draws an outline in space. */
function wireOf(kernel: OcctKernel, loop: Loop, matrix?: number[]): ShapeHandle {
  const at = places(matrix);
  const upright = new Vector3(0, 0, 1);
  const normal = point((matrix ? upright.transformDirection(new Matrix4().fromArray(matrix)) : upright).toArray() as Vec3);
  return kernel.makeWire(
    loop.map(({ curve, flipped }) => {
      if (curve.kind === 'circle') return kernel.makeCircleEdge(at(curve.center), normal, curve.radius);
      const [from, to] = flipped ? [curve.to, curve.from] : [curve.from, curve.to];
      if (curve.kind === 'line') return kernel.makeLineEdge(at(from), at(to));
      return kernel.makeArcEdge(at(from), at(middleOf(curve)), at(to));
    }),
  );
}

function faceOf(kernel: OcctKernel, { outer, holes }: Region): ShapeHandle {
  const face = kernel.makeFace(wireOf(kernel, outer));
  return holes.length ? kernel.addHolesInFace(face, holes.map((h) => wireOf(kernel, h))) : face;
}

const curvesOf = ({ outer, holes }: Region): Drawn[] => [outer, ...holes].flat().map(({ curve }) => curve);

/** The curve each edge of a drawn shape was made from. */
function edgeNames(kernel: OcctKernel, shape: ShapeHandle, curves: Drawn[], matrix?: number[]): string[] {
  const at = places(matrix);
  return kernel.getSubShapes(shape, 'edge').map((edge) => {
    const { first, last } = kernel.curveParameters(edge);
    const middle = vector(kernel.curvePointAtParam(edge, (first + last) / 2));
    const gaps = curves.map((curve) => {
      const own = vector(at(middleOf(curve)));
      // The middle of a full circle can be anywhere on it.
      const gap = curve.kind === 'circle'
        ? Math.abs(middle.distanceTo(vector(at(curve.center))) - curve.radius)
        : middle.distanceTo(own);
      return { id: curve.id, gap };
    });
    return gaps.reduce((a, b) => (b.gap < a.gap ? b : a)).id;
  });
}

/** The region given a depth, with its middle at a height of 0. */
function extruded(kernel: OcctKernel, id: string, region: Region, depth: number): ExactSolid {
  const face = faceOf(kernel, region);
  const names = edgeNames(kernel, face, curvesOf(region));
  const base = exact(face, [[]]);
  const history = withHistory(kernel, [base], (hashes, bound) =>
    kernel.extrudeWithHistory(face, 0, 0, depth, hashes, bound),
  );
  return named(kernel, history, [base], { side: (edge) => `${id}/${names[edge]}`, feature: id });
}

function revolved(kernel: OcctKernel, body: Extract<Made, { kind: 'revolve' }>, region: Region, axis: Recipe['axis']) {
  if (!axis) throw new Error('the line it is turned around is missing');
  const [from, to] = [axis.from, axis.to].map((p) => new Vector3(p[0], p[1], 0));
  const along = to.clone().sub(from).normalize();
  const side = new Vector3(-along.y, along.x, 0);
  const reach = curvesOf(region).flatMap(pointsAlong).map((p) => new Vector3(p[0], p[1], 0).sub(from).dot(side));
  if (Math.min(...reach) < -SAME && Math.max(...reach) > SAME) {
    throw new Error('the line it is turned around runs through the outline');
  }
  const face = faceOf(kernel, region);
  const names = edgeNames(kernel, face, curvesOf(region));
  const base = exact(face, [[]]);
  const angle = (Math.min(Math.abs(body.angle), FULL_TURN) * Math.PI) / 180;
  const direction = point((body.reverse ? along.negate() : along).toArray() as Vec3);
  const history = withHistory(kernel, [base], (hashes, bound) =>
    kernel.revolveWithHistory(face, { point: point(from.toArray() as Vec3), direction }, angle, hashes, bound),
  );
  return named(kernel, history, [base], { side: (edge) => `${body.id}/${names[edge]}`, feature: body.id });
}

const PIECES = 16;

/** Places spread along a curve, enough to tell which side of a line it lies on. */
function pointsAlong(curve: Drawn): Vec2[] {
  if (curve.kind === 'line') return [curve.from, curve.to];
  const { start, sweep } = curve.kind === 'arc' ? curve : { start: 0, sweep: 2 * Math.PI };
  return Array.from({ length: PIECES + 1 }, (_, i): Vec2 => {
    const angle = start + (sweep * i) / PIECES;
    return [curve.center[0] + curve.radius * Math.cos(angle), curve.center[1] + curve.radius * Math.sin(angle)];
  });
}

/** An outline led along lines, starting from whichever end of them is closer to it. */
function swept(kernel: OcctKernel, id: string, region: Region, path: NonNullable<Recipe['path']>): ExactSolid {
  const at = places(path.matrix);
  const ends = path.lines.map(({ curve }) => curve).flatMap((c) => (c.kind === 'circle' ? [] : [c.from, c.to]));
  const height = (p: Vec2) => Math.abs(at(p).z);
  const first = path.lines[0];
  const start = first.curve.kind === 'circle' ? undefined : first.flipped ? first.curve.to : first.curve.from;
  const last = path.lines.at(-1)!;
  const end = last.curve.kind === 'circle' ? undefined : last.flipped ? last.curve.from : last.curve.to;
  const isBackwards = ends.length > 0 && start && end && height(end) < height(start) - SAME;
  const lines = isBackwards
    ? path.lines.toReversed().map(({ curve, flipped }) => ({ curve, flipped: !flipped }))
    : path.lines;
  const spine = wireOf(kernel, lines, path.matrix);
  const led = (loop: Loop): ExactSolid => {
    const wire = wireOf(kernel, loop);
    const names = edgeNames(kernel, wire, loop.map(({ curve }) => curve));
    const base = exact(wire, []);
    const history = withHistory(kernel, [base], (hashes, bound) =>
      kernel.sweepWithHistory(wire, spine, hashes, bound, {
        transitionMode: TransitionMode.RightCorner, tol3d: TOLERANCE,
      }),
    );
    return named(kernel, history, [base], { side: (edge) => `${id}/${names[edge]}`, feature: id });
  };
  return cut(kernel, led(region.outer), region.holes.map(led));
}

function lofted(kernel: OcctKernel, body: Extract<Made, { kind: 'loft' }>, sections: Section[]): ExactSolid {
  const loops = sections.map(({ profile, matrix }) => {
    if (profile.problem) throw new Error(profile.problem);
    const [region, ...others] = profile.regions;
    if (others.length || region.holes.length) throw new Error('each of its sketches may only have one outline');
    return { loop: region.outer, matrix };
  });
  if (loops.length < 2) throw new Error('it needs two or more sketches');
  const wires = loops.map(({ loop, matrix }) => wireOf(kernel, loop, matrix));
  const [{ loop }] = loops;
  const names = edgeNames(kernel, wires[0], loop.map(({ curve }) => curve));
  const bases = wires.map((wire) => exact(wire, []));
  const history = withHistory(kernel, bases, (hashes, bound) =>
    kernel.loftWithHistory(wires, true, !!body.straight, hashes, bound),
  );
  return named(kernel, history, bases, {
    side: (edge, input) => (input ? undefined : `${body.id}/${names[edge]}`), feature: body.id,
  });
}

/** What a body's sketches make, where they make it. An extrusion has its middle at a height of 0. */
export function raw(kernel: OcctKernel, { body, sections, axis, path }: Recipe): ExactSolid {
  const made = body as Made;
  if (!sections?.length) throw new Error('the sketch it is made from is missing');
  if (made.kind === 'loft') return lofted(kernel, made, sections);
  const [{ profile }] = sections;
  if (profile.problem) throw new Error(profile.problem);
  const solids = profile.regions.map((region) => {
    if (made.kind === 'extrude') return extruded(kernel, made.id, region, made.size[2]);
    if (made.kind === 'revolve') return revolved(kernel, made, region, axis);
    if (!path?.lines.length) throw new Error('the lines it follows have to join up into one, without forks');
    return swept(kernel, made.id, region, path);
  });
  return fuse(kernel, solids);
}

/** A body made from sketches, centred on the origin and as large as it says. */
export function centred(kernel: OcctKernel, recipe: Recipe, solid: ExactSolid): ExactSolid {
  const body = recipe.body as Made;
  const { center, size }: { center: number[]; size: number[] } =
    body.kind === 'extrude'
      ? { ...recipe.sections![0].profile, center: [...recipe.sections![0].profile.center, body.size[2] / 2] }
      : body.box;
  const [x, y, z] = center.map((v) => -v);
  const moved = exact(kernel.translate(solid.shape, x, y, z), solid.faces);
  const factor = body.size.map((s, i) => (i < size.length ? s / (size[i] || 1) : 1)) as Vec3;
  // Differences that only come from rounding do not count.
  return stretch(kernel, moved, factor.map((f) => (Math.abs(f - 1) < TOLERANCE ? 1 : f)) as Vec3);
}
