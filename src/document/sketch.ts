import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Curve, SketchFeature, SketchPlane, SketchPoint, Vec2, Vec3 } from './types';

/** Questions about a sketch: where it lies, and which closed outlines its curves make. */

/** The point every sketch has, where its plane's origin is. It cannot be moved and is not stored. */
export const ORIGIN: SketchPoint = { id: 'origin', at: [0, 0] };

/** Ends closer than this meet (mm). */
const SAME = 1e-3;
/** Pieces a full turn is cut into when checking how outlines lie to each other. */
const TURN_PIECES = 96;
/** A plane whose normal is closer to upright than this lies flat. */
const FLAT = 0.999999;

export const pointsOf = (sketch: SketchFeature): SketchPoint[] => [ORIGIN, ...sketch.points];

export const placesOf = (sketch: SketchFeature): Map<string, Vec2> =>
  new Map(pointsOf(sketch).map((p) => [p.id, p.at]));

/** Ids of the points a curve is drawn through. */
export const curvePoints = (curve: Curve): string[] => {
  if (curve.kind === 'line') return [curve.from, curve.to];
  return curve.kind === 'circle' ? [curve.center] : [curve.center, curve.from, curve.to];
};

export const between = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** How a plane's own axes stand in space: across is level, and up is as upright as it can be. */
export function planeTurn({ normal, across }: SketchPlane): Quaternion {
  const z = new Vector3(...normal).normalize();
  const usual = () => (Math.abs(z.z) > FLAT ? new Vector3(1, 0, 0) : new Vector3(0, 0, 1).cross(z));
  const x = across ? new Vector3(...across).projectOnPlane(z) : usual();
  x.normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z));
}

/** From a sketch's own coordinates to the scene's. */
export const planeMatrix = (plane: SketchPlane): Matrix4 =>
  new Matrix4().compose(new Vector3(...plane.origin), planeTurn(plane), new Vector3(1, 1, 1));

/** A curve with its places worked out. Arcs run anticlockwise. */
export type Drawn = { id: string } & (
  | { kind: 'line'; from: Vec2; to: Vec2 }
  | { kind: 'circle'; center: Vec2; radius: number }
  | { kind: 'arc'; center: Vec2; radius: number; from: Vec2; to: Vec2; start: number; sweep: number }
);

const angleTo = (center: Vec2, [x, y]: Vec2) => Math.atan2(y - center[1], x - center[0]);

const around = (center: Vec2, radius: number, angle: number): Vec2 => [
  center[0] + radius * Math.cos(angle),
  center[1] + radius * Math.sin(angle),
];

export function drawn(curve: Curve, places: Map<string, Vec2>): Drawn {
  const at = (id: string) => places.get(id) ?? ORIGIN.at;
  const { id } = curve;
  if (curve.kind === 'line') return { id, kind: 'line', from: at(curve.from), to: at(curve.to) };
  const center = at(curve.center);
  if (curve.kind === 'circle') return { id, kind: 'circle', center, radius: curve.radius };
  const [from, to] = [at(curve.from), at(curve.to)];
  const start = angleTo(center, from);
  const turn = (angleTo(center, to) - start) % (2 * Math.PI);
  const sweep = turn <= 1e-9 ? turn + 2 * Math.PI : turn;
  return { id, kind: 'arc', center, radius: between(center, from), from, to, start, sweep };
}

/** Points along a curve, from one end to the other. */
export function traced(curve: Drawn): Vec2[] {
  if (curve.kind === 'line') return [curve.from, curve.to];
  const { start, sweep } = curve.kind === 'arc' ? curve : { start: 0, sweep: 2 * Math.PI };
  const pieces = Math.max(2, Math.ceil((sweep / (2 * Math.PI)) * TURN_PIECES));
  return Array.from({ length: pieces + 1 }, (_, i) =>
    around(curve.center, curve.radius, start + (sweep * i) / pieces),
  );
}

export const middleOf = (curve: Drawn): Vec2 => {
  if (curve.kind === 'line') return [0, 1].map((i) => (curve.from[i] + curve.to[i]) / 2) as Vec2;
  const angle = curve.kind === 'arc' ? curve.start + curve.sweep / 2 : Math.PI / 4;
  return around(curve.center, curve.radius, angle);
};

/** The places where a curve can reach furthest along an axis. */
function extremes(curve: Drawn): Vec2[] {
  if (curve.kind === 'line') return [curve.from, curve.to];
  const quarters = [0, 1, 2, 3].map((q) => (q * Math.PI) / 2);
  if (curve.kind === 'circle') return quarters.map((a) => around(curve.center, curve.radius, a));
  const passed = quarters.filter((a) => {
    const turn = (((a - curve.start) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    return turn < curve.sweep;
  });
  return [curve.from, curve.to, ...passed.map((a) => around(curve.center, curve.radius, a))];
}

/** A closed outline, its curves in order. `flipped` ones are run through backwards. */
export type Loop = { curve: Drawn; flipped: boolean }[];

/** What can be extruded: outlines, each with the holes directly inside it. */
export interface Profile {
  regions: { outer: Loop; holes: Loop[] }[];
  /** The box around all of them, in the sketch's coordinates. */
  center: Vec2;
  size: Vec2;
  /** Every curve, construction lines too. */
  curves: Drawn[];
  /** Why there is nothing to extrude. */
  problem?: string;
}

const broken = (problem: string, curves: Drawn[]): Profile => ({
  regions: [], center: [0, 0], size: [0, 0], curves, problem,
});

const keyOf = ([x, y]: Vec2) => `${Math.round(x / SAME)},${Math.round(y / SAME)}`;

/** Follows curves that meet end to end. Loose ends are ignored, as they enclose nothing. */
function loopsOf(curves: Drawn[]): Loop[] | undefined {
  const loops: Loop[] = curves.filter((c) => c.kind === 'circle').map((curve) => [{ curve, flipped: false }]);
  let open = curves.flatMap((c) => (c.kind === 'circle' ? [] : [c]));
  const meeting = () => {
    const ends = new Map<string, typeof open>();
    for (const c of open) for (const end of [c.from, c.to]) {
      ends.set(keyOf(end), [...(ends.get(keyOf(end)) ?? []), c]);
    }
    return ends;
  };
  let ends = meeting();
  for (let before = -1; before !== open.length; ends = meeting()) {
    before = open.length;
    open = open.filter((c) => [c.from, c.to].every((end) => ends.get(keyOf(end))!.length > 1));
  }
  if ([...ends.values()].some((list) => list.length > 2)) return undefined;

  const left = new Set(open);
  for (const first of open) {
    if (!left.has(first)) continue;
    const loop: Loop = [];
    let curve = first;
    let flipped = false;
    while (left.delete(curve)) {
      loop.push({ curve, flipped });
      const end: Vec2 = flipped ? curve.from : curve.to;
      const next: (typeof open)[number] | undefined = ends.get(keyOf(end))!.find((c) => left.has(c));
      if (!next) break;
      flipped = keyOf(next.from) !== keyOf(end);
      curve = next;
    }
    loops.push(loop);
  }
  return loops;
}

/** A loop as one line of points that ends where it began. */
const trace = (loop: Loop): Vec2[] =>
  loop.flatMap(({ curve, flipped }, i) => {
    const points = flipped ? traced(curve).reverse() : traced(curve);
    return i ? points.slice(1) : points;
  });

const side = (a: Vec2, b: Vec2, p: Vec2) =>
  (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);

const box = (points: Vec2[]) => ({
  min: [0, 1].map((i) => Math.min(...points.map((p) => p[i]))) as Vec2,
  max: [0, 1].map((i) => Math.max(...points.map((p) => p[i]))) as Vec2,
});

const areApart = (a: ReturnType<typeof box>, b: ReturnType<typeof box>) =>
  [0, 1].some((i) => a.max[i] < b.min[i] || b.max[i] < a.min[i]);

const meet = (a: Vec2, b: Vec2, c: Vec2, d: Vec2) =>
  side(a, b, c) * side(a, b, d) <= 0 &&
  side(c, d, a) * side(c, d, b) <= 0 &&
  !areApart(box([a, b]), box([c, d]));

/** Whether any two of these closed lines cross or touch, or one meets itself. */
function anyMeet(lines: Vec2[][]): boolean {
  const boxes = lines.map(box);
  return lines.some((line, i) =>
    lines.slice(i).some((other, offset) => {
      if (offset && areApart(boxes[i], boxes[i + offset])) return false;
      for (let m = 1; m < line.length; m++) {
        // Neighbours on the same line share an end, and so do its first and last piece.
        const end = !offset && m === 1 ? other.length - 1 : other.length;
        for (let n = offset ? 1 : m + 2; n < end; n++) {
          if (meet(line[m - 1], line[m], other[n - 1], other[n])) return true;
        }
      }
      return false;
    }),
  );
}

function inside([x, y]: Vec2, line: Vec2[]): boolean {
  let result = false;
  for (let i = 1; i < line.length; i++) {
    const [[x1, y1], [x2, y2]] = [line[i - 1], line[i]];
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) result = !result;
  }
  return result;
}

const profiles = new WeakMap<SketchFeature, Profile>();

/** The closed outlines of a sketch. An outline inside another is a hole in it, and so on. */
export function profileOf(sketch: SketchFeature): Profile {
  let profile = profiles.get(sketch);
  if (!profile) profiles.set(sketch, (profile = findProfile(sketch)));
  return profile;
}

function findProfile(sketch: SketchFeature): Profile {
  const places = placesOf(sketch);
  const curves = sketch.curves.map((c) => drawn(c, places));
  const loops = loopsOf(curves.filter((_, i) => !sketch.curves[i].construction));
  if (!loops) return broken('more than two lines of the sketch meet at one point', curves);
  if (!loops.length) return broken('the sketch has no closed outline', curves);
  const lines = loops.map(trace);
  if (anyMeet(lines)) return broken('outlines of the sketch cross or touch each other', curves);

  const outsideOf = lines.map((line, i) =>
    lines.flatMap((other, j) => (i !== j && inside(line[0], other) ? [j] : [])),
  );
  const regions = loops.flatMap((outer, i) => {
    const depth = outsideOf[i].length;
    if (depth % 2) return [];
    const holes = loops.filter((_, j) => outsideOf[j].length === depth + 1 && outsideOf[j].includes(i));
    return [{ outer, holes }];
  });
  const { min, max } = box(loops.flat().flatMap(({ curve }) => extremes(curve)));
  return {
    regions,
    curves,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2],
    size: [max[0] - min[0], max[1] - min[1]],
  };
}

/**
 * The lines of a sketch that something can be led along: all that join up, from one end to the
 * other. Empty if they fork or there are several.
 */
export function pathOf(sketch: SketchFeature): Loop {
  const places = placesOf(sketch);
  const curves = sketch.curves.filter((c) => !c.construction).map((c) => drawn(c, places));
  const [first] = curves;
  if (curves.length === 1 && first.kind === 'circle') return [{ curve: first, flipped: false }];
  const left = curves.flatMap((c) => (c.kind === 'circle' ? [] : [c]));
  if (!left.length || left.length !== curves.length) return [];
  const uses = new Map<string, number>();
  for (const end of left.flatMap((c) => [c.from, c.to])) uses.set(keyOf(end), (uses.get(keyOf(end)) ?? 0) + 1);
  const loose = [...uses].flatMap(([key, count]) => (count === 1 ? [key] : []));
  if (loose.length > 2 || [...uses.values()].some((count) => count > 2)) return [];

  let at = loose.length ? left.flatMap((c) => [c.from, c.to]).find((end) => keyOf(end) === loose[0])! : left[0].from;
  const path: Loop = [];
  while (left.length) {
    const next = left.findIndex((c) => [c.from, c.to].some((end) => keyOf(end) === keyOf(at)));
    if (next < 0) return [];
    const [curve] = left.splice(next, 1);
    const flipped = keyOf(curve.from) !== keyOf(at);
    path.push({ curve, flipped });
    at = flipped ? curve.from : curve.to;
  }
  return path;
}

export const onPlane = (plane: SketchPlane, [x, y]: Vec2, z = 0): Vec3 =>
  new Vector3(x, y, z).applyMatrix4(planeMatrix(plane)).toArray();
