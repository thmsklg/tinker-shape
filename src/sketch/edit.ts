import { newId } from '../document/factory';
import { between, drawn, ORIGIN, placesOf, pointsOf, type Drawn } from '../document/sketch';
import { clean } from '../document/transform';
import type { Curve, OffsetPair, Rule, SketchFeature, SketchPoint, Vec2 } from '../document/types';
import { isUsed } from '../document/usedEdges';
import { without } from './rules';

/** Changes to curves that are there already. Each gives a new sketch, or throws with what is in the way. */

const mustBeOwn = (sketch: SketchFeature, ...ids: string[]) => {
  if (ids.some((id) => isUsed(sketch, id))) throw new Error('That follows an edge of a part. Draw a line of your own there to change it.');
};

const TURN = 2 * Math.PI;
/** Places closer than this are the same (mm). */
const SAME = 1e-4;
const turnOf = (angle: number) => ((angle % TURN) + TURN) % TURN;
const angleAt = ({ center }: { center: Vec2 }, [x, y]: Vec2) => Math.atan2(y - center[1], x - center[0]);
const minus = (a: Vec2, b: Vec2): Vec2 => [a[0] - b[0], a[1] - b[1]];
const along = (a: Vec2, d: Vec2, t: number): Vec2 => [a[0] + d[0] * t, a[1] + d[1] * t];
const isSame = (a: Vec2, b: Vec2) => between(a, b) < SAME;

/** Where a place is along a curve: 0 at its start, 1 at its end. Beyond a line's ends it goes on. */
function share(curve: Drawn, at: Vec2): number {
  if (curve.kind === 'line') {
    const d = minus(curve.to, curve.from);
    const [x, y] = minus(at, curve.from);
    return (x * d[0] + y * d[1]) / (d[0] ** 2 + d[1] ** 2);
  }
  if (curve.kind === 'circle') return turnOf(angleAt(curve, at)) / TURN;
  return turnOf(angleAt(curve, at) - curve.start) / curve.sweep;
}

const isOn = (curve: Drawn, at: Vec2): boolean => {
  if (curve.kind === 'circle') return true;
  if (isSame(at, curve.from) || isSame(at, curve.to)) return true;
  const t = share(curve, at);
  return t >= 0 && t <= 1;
};

/** Where two curves meet if both went on for ever, or all the way round. */
function crossings(a: Drawn, b: Drawn): Vec2[] {
  if (a.kind === 'line' && b.kind === 'line') {
    const [d, e, gap] = [minus(a.to, a.from), minus(b.to, b.from), minus(b.from, a.from)];
    const cross = d[0] * e[1] - d[1] * e[0];
    // Parallel, allowing for rounding.
    if (Math.abs(cross) < 1e-9 * Math.hypot(...d) * Math.hypot(...e)) return [];
    return [along(a.from, d, (gap[0] * e[1] - gap[1] * e[0]) / cross)];
  }
  if (b.kind === 'line') return crossings(b, a);
  if (a.kind === 'line') {
    const length = between(a.from, a.to);
    const d = minus(a.to, a.from).map((v) => v / length) as Vec2;
    const gap = minus(b.center, a.from);
    const middle = along(a.from, d, gap[0] * d[0] + gap[1] * d[1]);
    return aside(middle, d, b.radius, between(middle, b.center));
  }
  const distance = between(a.center, b.center);
  if (distance < SAME) return [];
  const d = minus(b.center, a.center).map((v) => v / distance) as Vec2;
  const reach = (distance ** 2 + a.radius ** 2 - b.radius ** 2) / (2 * distance);
  return aside(along(a.center, d, reach), [-d[1], d[0]], a.radius, Math.abs(reach));
}

/** The places on a circle at a distance from its centre, either side of the middle. */
function aside(middle: Vec2, direction: Vec2, radius: number, distance: number): Vec2[] {
  if (distance > radius + SAME) return [];
  const half = Math.sqrt(Math.max(radius ** 2 - distance ** 2, 0));
  return half < SAME ? [middle] : [along(middle, direction, half), along(middle, direction, -half)];
}

/** Builds a changed sketch. Points are shared with what is there already where they coincide. */
class Edit {
  private places: Map<string, Vec2>;
  private points: SketchPoint[] = [];
  private rules: Rule[] = [];

  constructor(private sketch: SketchFeature) {
    this.places = placesOf(sketch);
  }

  curve(id: string): { curve: Curve; shape: Drawn } {
    const curve = this.sketch.curves.find((c) => c.id === id)!;
    return { curve, shape: drawn(curve, this.places) };
  }

  /** Where other curves cross this one, or would if it went on. */
  cuts(id: string): { at: Vec2; by: string }[] {
    const { shape } = this.curve(id);
    return this.sketch.curves.flatMap((other) => {
      if (other.id === id) return [];
      const cutter = drawn(other, this.places);
      return crossings(shape, cutter).filter((at) => isOn(cutter, at)).map((at) => ({ at, by: other.id }));
    });
  }

  /** The point at a place, kept on the curves that cross there. */
  point(at: Vec2, ...on: string[]): string {
    const there = [...pointsOf(this.sketch), ...this.points].find((p) => isSame(p.at, at));
    if (there) return there.id;
    const id = newId();
    this.points.push({ id, at: at.map(clean) as Vec2 });
    on.forEach((curve) => this.rule({ id: newId(), kind: 'on', point: id, curve }));
    return id;
  }

  /** Where a point is, also a new one. */
  place(id: string): Vec2 {
    return this.places.get(id) ?? this.points.find((p) => p.id === id)!.at;
  }

  rule(rule: Rule): void {
    this.rules.push(rule);
  }

  finish(curves: Curve[], isLeft: (rule: Rule) => boolean = () => true): SketchFeature {
    const rules = [...this.sketch.rules.filter(isLeft), ...this.rules];
    return without({ ...this.sketch, points: [...this.sketch.points, ...this.points], curves, rules }, []);
  }
}

/** A line cut short is no longer as long as others, and its middle is elsewhere. */
const fitsAfterCut = (id: string, isLine: boolean) => (rule: Rule) =>
  !(rule.kind === 'middle' && rule.line === id) && !(isLine && rule.kind === 'equal' && rule.of.includes(id));

/** Takes away the piece of a curve at a place, up to where others cross it. */
export function trimmed(sketch: SketchFeature, id: string, at: Vec2): SketchFeature {
  mustBeOwn(sketch, id);
  const edit = new Edit(sketch);
  const { curve, shape } = edit.curve(id);
  const clicked = share(shape, at);
  const all = edit.cuts(id).filter((cut) => isOn(shape, cut.at)).map((cut) => ({ ...cut, t: share(shape, cut.at) }));

  if (curve.kind === 'circle') {
    const cuts = all.sort((a, b) => a.t - b.t);
    // One crossing leaves no piece to take away but all of it.
    if (cuts.length < 2) return without(sketch, [id]);
    const before = cuts.findLast((c) => c.t < clicked) ?? cuts.at(-1)!;
    const after = cuts.find((c) => c.t >= clicked) ?? cuts[0];
    const { radius, ...rest } = curve;
    const arc: Curve = { ...rest, kind: 'arc', from: edit.point(after.at, after.by), to: edit.point(before.at, before.by) };
    return asRadius(edit.finish(sketch.curves.map((c) => (c.id === id ? arc : c))), id);
  }

  const inside = all.filter((c) => shape.kind !== 'circle' && ![shape.from, shape.to].some((end) => isSame(c.at, end))).sort((a, b) => a.t - b.t);
  const before = inside.findLast((c) => c.t < clicked);
  const after = inside.find((c) => c.t >= clicked);
  if (!before && !after) return without(sketch, [id]);
  const pieces: Curve[] = [];
  if (before) pieces.push({ ...curve, to: edit.point(before.at, before.by) });
  if (after) {
    const from = edit.point(after.at, after.by);
    pieces.push({ ...curve, id: before ? newId() : id, from });
    // What was one line or arc still lies along itself.
    if (before) {
      edit.rule({ id: newId(), kind: 'on', point: from, curve: id });
      if (curve.kind === 'line') edit.rule({ id: newId(), kind: 'on', point: curve.to, curve: id });
    }
  }
  return edit.finish(
    sketch.curves.flatMap((c) => (c.id === id ? pieces : [c])),
    fitsAfterCut(id, curve.kind === 'line'),
  );
}

/** A circle that became an arc is measured by its radius. */
const asRadius = (sketch: SketchFeature, id: string): SketchFeature => ({
  ...sketch,
  rules: sketch.rules.map((r) =>
    r.kind === 'diameter' && r.curve === id ? { id: r.id, kind: 'radius', curve: id, value: r.value / 2 } : r,
  ),
});

/** Lengthens a line or arc, at the end closer to a place, to the next curve in its way. */
export function extended(sketch: SketchFeature, id: string, at: Vec2): SketchFeature {
  mustBeOwn(sketch, id);
  const edit = new Edit(sketch);
  const { curve, shape } = edit.curve(id);
  if (curve.kind === 'circle' || shape.kind === 'circle') throw new Error('A circle has no end to lengthen.');
  const isEnd = between(at, shape.to) <= between(at, shape.from);
  /** How far beyond the end a crossing is, as a share of the curve. */
  const beyond = (place: Vec2) => {
    const t = share(shape, place);
    if (shape.kind === 'line') return isEnd ? t - 1 : -t;
    const turn = turnOf(angleAt(shape, place) - shape.start);
    return isEnd ? turn - shape.sweep : TURN - turn;
  };
  const isFree = (place: Vec2) => !isSame(place, shape.from) && !isSame(place, shape.to);
  const [next] = edit.cuts(id)
    .filter((c) => isFree(c.at) && beyond(c.at) > 0 && (shape.kind === 'line' || !isOn(shape, c.at)))
    .sort((a, b) => beyond(a.at) - beyond(b.at));
  if (!next) throw new Error('There is nothing in that direction to lengthen it to.');
  const end = edit.point(next.at, next.by);
  return edit.finish(
    sketch.curves.map((c) => (c.id === id ? { ...curve, [isEnd ? 'to' : 'from']: end } : c)),
    fitsAfterCut(id, curve.kind === 'line'),
  );
}

/** The two lines that meet at a point, and nothing else. */
function cornerAt(sketch: SketchFeature, point: string) {
  const meeting = sketch.curves.filter((c) => c.kind !== 'circle' && !c.construction && (c.from === point || c.to === point));
  const lines = meeting.flatMap((c) => (c.kind === 'line' ? [c] : []));
  return lines.length === 2 && meeting.length === 2 ? lines : undefined;
}

export const isCorner = (sketch: SketchFeature, point: string) => !!cornerAt(sketch, point);

/** Most of the shorter line that a new rounding takes. */
const ROUND_SHARE = 0.25;

/** A radius that suits a corner, in whole mm where there is room. */
export function cornerRadius(sketch: SketchFeature, point: string): number {
  const places = placesOf(sketch);
  const lengths = (cornerAt(sketch, point) ?? []).map((l) => between(places.get(l.from)!, places.get(l.to)!));
  const most = Math.min(...lengths) * ROUND_SHARE;
  return most >= 1 ? Math.floor(most) : clean(most);
}

/** Rounds the corner at a point. Gives the id of the radius too, so that it can be changed. */
export function rounded(sketch: SketchFeature, point: string, radius: number): { sketch: SketchFeature; radius: string } {
  const lines = cornerAt(sketch, point);
  if (!lines) throw new Error('Click a corner where two lines meet.');
  mustBeOwn(sketch, ...lines.map((l) => l.id));
  const places = placesOf(sketch);
  const corner = places.get(point)!;
  const directions = lines.map((l) => {
    const far = places.get(l.from === point ? l.to : l.from)!;
    const length = between(corner, far);
    return { d: minus(far, corner).map((v) => v / length) as Vec2, length };
  });
  const [{ d: u }, { d: v }] = directions;
  const half = Math.acos(Math.min(Math.max(u[0] * v[0] + u[1] * v[1], -1), 1)) / 2;
  const back = radius / Math.tan(half);
  if (half < 1e-4 || Math.PI / 2 - half < 1e-4) throw new Error('These lines make no corner to round.');
  if (directions.some(({ length }) => back >= length)) throw new Error(`There is no room for a radius of ${clean(radius)} mm.`);

  const edit = new Edit(sketch);
  const ends = [u, v].map((d) => edit.point(along(corner, d, back)));
  const bisector: Vec2 = [u[0] + v[0], u[1] + v[1]];
  const centre = edit.point(along(corner, bisector, radius / Math.sin(half) / Math.hypot(...bisector)));
  const isLeft = u[0] * v[1] - u[1] * v[0] > 0;
  // Seen from its middle, the arc runs anticlockwise from the one line to the other.
  const [from, to] = isLeft ? [ends[1], ends[0]] : ends;
  const arc: Curve = { id: newId(), kind: 'arc', center: centre, from, to };
  const size: Rule = { id: newId(), kind: 'radius', curve: arc.id, value: radius };
  edit.rule(size);
  for (const line of lines) {
    edit.rule({ id: newId(), kind: 'tangent', of: [line.id, arc.id] });
    // Whatever was measured to the corner still is: it stays where both lines point.
    if (point === ORIGIN.id || sketch.rules.some((r) => mentions(r, point))) {
      edit.rule({ id: newId(), kind: 'on', point, curve: line.id });
    }
  }
  const curves = sketch.curves.map((c) => {
    const i = lines.findIndex((l) => l.id === c.id);
    return i < 0 ? c : { ...c, [lines[i].from === point ? 'from' : 'to']: ends[i] } as Curve;
  });
  const isLine = (id: string) => lines.some((l) => l.id === id);
  const result = edit.finish([...curves, arc], (r) =>
    !(r.kind === 'middle' && isLine(r.line)) && !(r.kind === 'equal' && r.of.some(isLine)));
  return { sketch: result, radius: size.id };
}

const mentions = (rule: Rule, id: string) => JSON.stringify(rule).includes(`"${id}"`);

/** Curves that join up end to end with this one, as far as that is clear. */
function chainFrom(sketch: SketchFeature, id: string): Curve[] {
  const first = sketch.curves.find((c) => c.id === id)!;
  if (first.kind === 'circle') return [first];
  const alike = sketch.curves.filter((c) => c.kind !== 'circle' && !c.construction === !first.construction);
  const at = (point: string) => alike.filter((c) => c.kind !== 'circle' && (c.from === point || c.to === point));
  const found = new Set<Curve>([first]);
  for (const curve of found) {
    if (curve.kind === 'circle') continue;
    for (const end of [curve.from, curve.to]) if (at(end).length === 2) at(end).forEach((c) => found.add(c));
  }
  return [...found];
}

/** How far a place is from a curve, and to which side: positive is right of it, and outside of an arc. */
export function gapTo(curve: Drawn, at: Vec2): number {
  if (curve.kind !== 'line') return between(curve.center, at) - curve.radius;
  const d = minus(curve.to, curve.from);
  const [x, y] = minus(at, curve.from);
  return (x * d[1] - y * d[0]) / Math.hypot(...d);
}

/** The distance from a curve to a place, for showing and rounding. */
export const offsetTo = (sketch: SketchFeature, id: string, at: Vec2): number =>
  gapTo(drawn(sketch.curves.find((c) => c.id === id)!, placesOf(sketch)), at);

/**
 * Draws a curve, and all that it joins up with, once more at a distance. A positive distance is to
 * the right of the curve, or outside of it. Gives the id of the distance too.
 */
export function offset(sketch: SketchFeature, id: string, distance: number): { sketch: SketchFeature; distance: string } {
  const edit = new Edit(sketch);
  const chain = chainFrom(sketch, id);
  const side = new Map<string, number>([[id, distance]]);
  // Curves that run the other way round have their sides swapped.
  const queue = [...chain];
  for (let guard = chain.length ** 2; queue.length && guard > 0; guard--) {
    const curve = queue.shift()!;
    if (side.has(curve.id) || curve.kind === 'circle') continue;
    const known = chain.find((c) => side.has(c.id) && c.kind !== 'circle' && [c.from, c.to].some((p) => p === curve.from || p === curve.to));
    if (!known || known.kind === 'circle') {
      queue.push(curve);
      continue;
    }
    const isForward = known.to === curve.from || known.from === curve.to;
    side.set(curve.id, side.get(known.id)! * (isForward ? 1 : -1));
  }
  const shifted = new Map(chain.map((curve): [string, Drawn] => {
    const { shape } = edit.curve(curve.id);
    const by = side.get(curve.id) ?? distance;
    if (shape.kind === 'line') {
      const d = minus(shape.to, shape.from);
      const normal = [d[1], -d[0]].map((v) => v / Math.hypot(...d)) as Vec2;
      return [curve.id, { ...shape, from: along(shape.from, normal, by), to: along(shape.to, normal, by) }];
    }
    const radius = shape.radius + by;
    if (radius < SAME) throw new Error('There is no room for that distance inside.');
    if (shape.kind === 'circle') return [curve.id, { ...shape, radius }];
    const out = (p: Vec2) => along(shape.center, minus(p, shape.center), radius / shape.radius);
    return [curve.id, { ...shape, radius, from: out(shape.from), to: out(shape.to) }];
  }));

  const made = new Map<string, string>();
  const smooth = new Set<string>();
  const copyOf = (end: string, curve: Curve): string => {
    const known = made.get(end);
    if (known) return known;
    const shape = shifted.get(curve.id)! as Exclude<Drawn, { kind: 'circle' }>;
    const own = curve.kind !== 'circle' && curve.from === end ? shape.from : shape.to;
    const other = chain.find((c) => c !== curve && c.kind !== 'circle' && (c.from === end || c.to === end));
    let at = own;
    if (other && other.kind !== 'circle') {
      const next = shifted.get(other.id)! as typeof shape;
      const facing = other.from === end ? next.from : next.to;
      // Where the two run on smoothly their ends still meet; at a corner both end where they cross.
      if (between(own, facing) < SAME * 10) smooth.add(end);
      else {
        const [closest] = crossings(shape, next).sort((a, b) => between(a, own) - between(b, own));
        if (!closest) throw new Error('There is no room for that distance at a corner.');
        at = closest;
      }
    }
    const id = edit.point(at);
    made.set(end, id);
    return id;
  };

  const rule = newId();
  const pairs: OffsetPair[] = [];
  const copies = chain.map((curve): Curve => {
    const copy = newId();
    const isOut = (side.get(curve.id) ?? distance) > 0;
    const pair = { from: curve.id, to: copy, side: isOut ? 1 : -1 } as OffsetPair;
    pairs.push(pair);
    if (curve.kind === 'circle') return { ...curve, id: copy, radius: (shifted.get(curve.id) as { radius: number }).radius };
    const [from, to] = [copyOf(curve.from, curve), copyOf(curve.to, curve)];
    return { ...curve, id: copy, from, to };
  });
  chain.forEach((curve, i) => {
    if (curve.kind !== 'circle') pairs[i].ends = [curve.from, curve.to].map((end) => smooth.has(end));
  });
  for (const [i, curve] of chain.entries()) {
    const copy = copies[i];
    if (curve.kind !== 'line' || copy.kind !== 'line') continue;
    const places = (['from', 'to'] as const).map((end) => edit.place(copy[end]));
    const d = minus(places[1], places[0]);
    const was = edit.curve(curve.id).shape as Extract<Drawn, { kind: 'line' }>;
    const e = minus(was.to, was.from);
    // Too far in, a side would have to turn around.
    if (d[0] * e[0] + d[1] * e[1] <= 0) throw new Error('There is no room for that distance inside.');
  }
  edit.rule({ id: rule, kind: 'offset', pairs, value: Math.abs(distance) });
  return { sketch: edit.finish([...sketch.curves, ...copies]), distance: rule };
}
