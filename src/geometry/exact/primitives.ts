import type { OcctKernel, ShapeHandle } from 'occt-wasm';
import type { Font } from 'opentype.js';
import type { Body, Vec3 } from '../../document/types';
import { gearModule, pitchRadius } from '../../document/gears';
import { threadProblem } from '../../document/threads';
import { gearOutline, pointOn, rootRadius, turned, type GearTeeth } from './gear';
import { cut, exact, point, stretch, vector, type ExactSolid } from './solid';
import { textRegions, type Contour, type Point } from './text';
import { threadedHole, threadedRod } from './thread';

/** Exact solids for the basic shapes, centred on the origin and exactly as big as they say. */

type Primitive<K extends Body['kind']> = Extract<Body, { kind: K }>;
type Round = Primitive<'cylinder' | 'cone' | 'ring'>;

/** Kept free inside a ring, however thick its wall is asked to be. */
const MIN_BORE = 0.01;
/** Kept between the bore of a gear and its teeth, in modules. */
const THINNEST_RIM = 0.5;
/** Slanted teeth run through an outline at least every so far around (radians). */
const TWIST_STEP = 0.25;

/** Names each face after the expected spot its centre is closest to. */
export function nameByPlace(kernel: OcctKernel, shape: ShapeHandle, id: string, spots: Record<string, Vec3>) {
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

/** Corners of a regular polygon, the first one at `start` (radians). */
const regular = (sides: number, start = 0): Point[] =>
  Array.from({ length: sides }, (_, i) => {
    const angle = start + (2 * Math.PI * i) / sides;
    return [Math.cos(angle), Math.sin(angle)];
  });

/** With a flat side towards the front. */
const standing = (sides: number) => regular(sides, -Math.PI / 2 + Math.PI / sides);

/** Tips and inner corners in turn, the first tip at the back. */
const starred = (points: number, innerRatio: number): Point[] =>
  regular(2 * points, Math.PI / 2).map(([x, y], i) => (i % 2 ? [x * innerRatio, y * innerRatio] : [x, y]));

const TRIANGLE: Point[] = [[-1, -1], [1, -1], [0, 1]];

/** A prism, or a pyramid if the top ratio is 0, over an outline that is stretched to fill the size. */
function faceted(
  kernel: OcctKernel,
  id: string,
  { size: [width, depth], outline: unit }: { size: Vec3; outline: Point[] },
  { height, bottom, top }: { height: number; bottom: number; top: number },
): ExactSolid {
  const sides = unit.length;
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
    return faceted(kernel, id, { size: body.size, outline: regular(body.sides) }, { height, bottom, top });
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

function torus(kernel: OcctKernel, { id, size: [width, depth, height], thickness }: Primitive<'torus'>): ExactSolid {
  const outer = width / 2;
  const tube = Math.min(thickness, outer - MIN_BORE);
  const round = exact(kernel.makeTorus(outer - tube / 2, tube / 2), [[`${id}/surface`]]);
  return stretch(kernel, round, [1, depth / width, height / tube]);
}

function hemisphere(kernel: OcctKernel, { id, size: [width, depth, height] }: Primitive<'hemisphere'>): ExactSolid {
  const radius = width / 2;
  const ball = exact(kernel.makeSphere(radius), [[`${id}/surface`]]);
  // Reaches past the ball on every side but the one that is cut.
  const below = box(kernel, `${id}/base`, [3 * radius, 3 * radius, 2 * radius]);
  const half = cut(kernel, ball, [exact(kernel.translate(below.shape, 0, 0, -radius), below.faces)]);
  const centred = exact(kernel.translate(half.shape, 0, 0, -radius / 2), half.faces);
  return stretch(kernel, centred, [1, depth / width, height / radius]);
}

function gear(kernel: OcctKernel, body: Primitive<'gear'>): ExactSolid {
  const { id, teeth, helix, bore, pressureAngle, backlash, size: [width, depth, height] } = body;
  const shape: GearTeeth = { teeth, module: gearModule(body), pressureAngle, backlash };
  const outline = gearOutline(shape);
  const twist = (height * Math.tan((helix * Math.PI) / 180)) / pitchRadius(shape);
  const level = (part: number) => wire(kernel, turned(outline, twist * part), height * (part - 0.5));
  const steps = Math.max(2, Math.ceil(Math.abs(twist) / TWIST_STEP));
  const solid = twist
    ? kernel.loft(Array.from({ length: steps + 1 }, (_, i) => level(i / steps)), true, false)
    : kernel.extrude(kernel.makeFace(level(0)), 0, 0, height);
  // Each side carries the name of its place in the outline, whatever order the kernel keeps them in.
  const middle = turned(outline, twist / 2);
  const spots = middle.map((segment, i) => [`tooth${i}`, [...pointOn(segment, 0.5), 0] as Vec3]);
  const named = nameByPlace(kernel, solid, id, {
    bottom: [0, 0, -height / 2], top: [0, 0, height / 2], ...Object.fromEntries(spots),
  });
  const hole = Math.min(bore / 2, rootRadius(shape) - THINNEST_RIM * shape.module);
  if (hole <= 0) return stretch(kernel, named, [1, depth / width, 1]);
  const shaft = exact(kernel.translate(kernel.makeCylinder(hole, 2 * height), 0, 0, -height), [
    [`${id}/bore`], [`${id}/bore`], [`${id}/bore`],
  ]);
  return stretch(kernel, cut(kernel, named, [shaft]), [1, depth / width, 1]);
}

function nut(kernel: OcctKernel, body: Primitive<'nut'>): ExactSolid {
  const { id, size } = body;
  const sides = { height: size[2], bottom: 1, top: 1 };
  const blank =
    body.outline === 'hexagon'
      ? faceted(kernel, id, { size, outline: regular(6) }, sides)
      : tapered(kernel, id, { ...body, kind: 'cylinder' } as unknown as Primitive<'cylinder'>, sides);
  return threadProblem(body) ? blank : threadedHole(kernel, blank, body);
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
    case 'torus':
      return torus(kernel, body);
    case 'hemisphere':
      return hemisphere(kernel, body);
    case 'pyramid':
      return faceted(kernel, body.id, { size: body.size, outline: standing(body.sides) }, { height, bottom: 1, top: 0 });
    case 'polygon':
      return faceted(kernel, body.id, { size: body.size, outline: standing(body.sides) }, { height, bottom: 1, top: 1 });
    case 'triangle':
      return faceted(kernel, body.id, { size: body.size, outline: TRIANGLE }, { height, bottom: 1, top: 1 });
    case 'star':
      return faceted(kernel, body.id, { size: body.size, outline: starred(body.points, body.innerRatio) }, { height, bottom: 1, top: 1 });
    case 'gear':
      return gear(kernel, body);
    case 'nut':
      return nut(kernel, body);
    case 'thread':
      return threadedRod(kernel, body);
  }
}
