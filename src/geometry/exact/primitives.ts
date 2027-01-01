import type { OcctKernel, ShapeHandle } from 'occt-wasm';
import type { Font } from 'opentype.js';
import type { Body, Vec3 } from '../../document/types';
import { cut, exact, point, stretch, vector, type ExactSolid } from './solid';
import { textRegions, type Contour, type Point } from './text';

/** Exact solids for the basic shapes, centred on the origin and exactly as big as they say. */

type Primitive<K extends Body['kind']> = Extract<Body, { kind: K }>;
type Round = Primitive<'cylinder' | 'cone' | 'ring'>;

/** Kept free inside a ring, however thick its wall is asked to be. */
const MIN_BORE = 0.01;

/** Names each face after the expected spot its centre is closest to. */
function nameByPlace(kernel: OcctKernel, shape: ShapeHandle, id: string, spots: Record<string, Vec3>) {
  const places = Object.entries(spots).map(([name, at]) => ({ name, at: vector(point(at)) }));
  const faces = kernel.getSubShapes(shape, 'face').map((face) => {
    const centre = vector(kernel.getSurfaceCenterOfMass(face));
    const { name } = places.reduce((a, b) =>
      b.at.distanceToSquared(centre) < a.at.distanceToSquared(centre) ? b : a,
    );
    return [`${id}/${name}`];
  });
  return exact(shape, faces);
}

function box(kernel: OcctKernel, id: string, [x, y, z]: Vec3): ExactSolid {
  const half: Vec3 = [x / 2, y / 2, z / 2];
  const shape = kernel.makeBoxFromCorners(point(half.map((h) => -h) as Vec3), point(half));
  return nameByPlace(kernel, shape, id, {
    left: [-half[0], 0, 0],
    right: [half[0], 0, 0],
    front: [0, -half[1], 0],
    back: [0, half[1], 0],
    bottom: [0, 0, -half[2]],
    top: [0, 0, half[2]],
  });
}

const flatFace = (kernel: OcctKernel, points: Vec3[]) =>
  kernel.makeFace(
    kernel.makeWire(
      points.map((p, i) => kernel.makeLineEdge(point(p), point(points[(i + 1) % points.length]))),
    ),
  );

const average = (points: Vec3[]): Vec3 =>
  [0, 1, 2].map((axis) => points.reduce((sum, p) => sum + p[axis], 0) / points.length) as Vec3;

/** A prism, or a pyramid if the top ratio is 0, over a regular polygon that fills the size. */
function faceted(
  kernel: OcctKernel,
  id: string,
  { size: [width, depth], sides }: { size: Vec3; sides: number },
  { height, bottom, top }: { height: number; bottom: number; top: number },
): ExactSolid {
  const angles = Array.from({ length: sides }, (_, i) => (2 * Math.PI * i) / sides);
  const unit = angles.map((a): Point => [Math.cos(a), Math.sin(a)]);
  // Few corners do not reach all the way round, so the outline is stretched to the full size.
  const [fitX, fitY] = [width, depth].map((length, axis) => {
    const values = unit.map((p) => p[axis]);
    const [min, max] = [Math.min(...values), Math.max(...values)];
    return (v: number) => ((v - (min + max) / 2) / (max - min)) * length;
  });
  const level = (ratio: number, z: number) =>
    unit.map(([x, y]): Vec3 => [fitX(x * ratio), fitY(y * ratio), z]);
  const low = level(bottom, -height / 2);
  const high = level(top, height / 2);

  // Every outline runs anticlockwise seen from outside, which makes the solid face outwards.
  const outlines: Record<string, Vec3[]> = { bottom: [...low].reverse() };
  if (top > 0) outlines.top = high;
  low.forEach((from, i) => {
    const next = (i + 1) % sides;
    outlines[`side${i}`] =
      top > 0 ? [from, low[next], high[next], high[i]] : [from, low[next], high[i]];
  });
  const shape = kernel.sewAndSolidify(Object.values(outlines).map((o) => flatFace(kernel, o)));
  const spots = Object.entries(outlines).map(([name, points]) => [name, average(points)]);
  return nameByPlace(kernel, shape, id, Object.fromEntries(spots));
}

function tapered(
  kernel: OcctKernel,
  id: string,
  body: Round,
  { height, bottom, top }: { height: number; bottom: number; top: number },
): ExactSolid {
  const [width, depth] = body.size;
  if (body.sides) {
    return faceted(kernel, id, { size: body.size, sides: body.sides }, { height, bottom, top });
  }
  const radius = width / 2;
  const upright =
    bottom === top
      ? kernel.makeCylinder(radius * bottom, height)
      : kernel.makeCone(radius * bottom, radius * top, height);
  const round = nameByPlace(kernel, kernel.translate(upright, 0, 0, -height / 2), id, {
    bottom: [0, 0, -height / 2],
    top: [0, 0, height / 2],
    side: [0, 0, 0],
  });
  return stretch(kernel, round, [1, depth / width, 1]);
}

function ring(kernel: OcctKernel, body: Primitive<'ring'>): ExactSolid {
  const [width, depth, height] = body.size;
  const outer = width / 2;
  const wall = Math.min(body.thickness, Math.min(width, depth) / 2 - MIN_BORE);
  const inner = 1 - wall / outer;
  const tube = tapered(kernel, body.id, body, { height, bottom: 1, top: 1 });
  // Taller than the ring, so the ends never lie in the same plane.
  const bore = tapered(kernel, `${body.id}/bore`, body, { height: 2 * height, bottom: inner, top: inner });
  return cut(kernel, tube, [bore]);
}

function wire(kernel: OcctKernel, contour: Contour, z: number) {
  const at = ([x, y]: Point) => point([x, y, z]);
  return kernel.makeWire(
    contour.map((segment) =>
      segment.length === 2
        ? kernel.makeLineEdge(at(segment[0]), at(segment[1]))
        : kernel.makeBezierEdge(segment.map(at)),
    ),
  );
}

function text(kernel: OcctKernel, font: Font, body: Primitive<'text'>): ExactSolid {
  const [width, depth, height] = body.size;
  const letters = textRegions(font, body.text, width, depth).map(({ outer, holes }) => {
    const face = kernel.makeFace(wire(kernel, outer, -height / 2));
    const inner = holes.map((hole) => wire(kernel, hole, -height / 2));
    return kernel.extrude(inner.length ? kernel.addHolesInFace(face, inner) : face, 0, 0, height);
  });
  if (!letters.length) return box(kernel, body.id, body.size);
  const shape = letters.length > 1 ? kernel.makeCompound(letters) : letters[0];
  // Numbered in the order they are built, which only changes with the text itself.
  const faces = Array.from({ length: kernel.subShapeCount(shape, 'face') }, (_, i) => [
    `${body.id}/${body.text}/${i}`,
  ]);
  return exact(shape, faces);
}

export function primitive(
  kernel: OcctKernel,
  font: Font,
  body: Exclude<Body, { kind: 'mesh' | 'group' } | { sketch: string }>,
): ExactSolid {
  const height = body.size[2];
  switch (body.kind) {
    case 'box':
      return box(kernel, body.id, body.size);
    case 'sphere': {
      const [width, depth] = body.size;
      const ball = exact(kernel.makeSphere(width / 2), [[`${body.id}/surface`]]);
      return stretch(kernel, ball, [1, depth / width, height / width]);
    }
    case 'cylinder':
      return tapered(kernel, body.id, body, { height, bottom: 1, top: 1 });
    case 'cone':
      return tapered(kernel, body.id, body, { height, bottom: 1, top: body.topRatio });
    case 'ring':
      return ring(kernel, body);
    case 'text':
      return text(kernel, font, body);
  }
}
