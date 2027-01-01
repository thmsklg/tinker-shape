import { newId } from '../document/factory';
import { between, drawn, placesOf, type Drawn } from '../document/sketch';
import { clean } from '../document/transform';
import type { Curve, Rule, SketchFeature, SketchPoint, Vec2 } from '../document/types';

/** A place in a sketch, and what is there already. */
export interface Spot {
  at: Vec2;
  /** An existing point, which is then used instead of a new one. */
  point?: string;
  /** A curve the new point has to stay on. */
  curve?: string;
}

export interface Drawing {
  sketch: SketchFeature;
  /** Rules suggested by how it was drawn. They are left out if something else settles them already. */
  hints: Rule[];
  /** Whether the shape has all its clicks. */
  done: boolean;
  /** The clicks the next shape starts with. */
  next: Spot[];
}

export type DrawTool = 'line' | 'corner' | 'centre' | 'circle' | 'arc';

const SAME_LEVEL = 1e-6;
const rule = (r: Rule extends infer R ? (R extends Rule ? Omit<R, 'id'> : never) : never) =>
  ({ ...r, id: newId() }) as Rule;
const line = (from: string, to: string, construction?: true): Curve => ({
  id: newId(), kind: 'line', from, to, ...(construction && { construction }),
});

/** Collects the parts of a new shape. */
class Draft {
  points: SketchPoint[] = [];
  curves: Curve[] = [];
  rules: Rule[] = [];
  hints: Rule[] = [];

  /** The point at a spot: the one that is there, or a new one. */
  point({ at, point, curve }: Spot): string {
    if (point) return point;
    const id = newId();
    this.points.push({ id, at: at.map(clean) as Vec2 });
    if (curve) this.hints.push(rule({ kind: 'on', point: id, curve }));
    return id;
  }

  /** Four sides from one corner to the opposite one. */
  rectangle(first: Spot, opposite: Spot): [string, string] {
    const [[x1, y1], [x2, y2]] = [first.at, opposite.at];
    const a = this.point(first);
    const b = this.point({ at: [x2, y1] });
    const c = this.point(opposite);
    const d = this.point({ at: [x1, y2] });
    const sides = [line(a, b), line(b, c), line(c, d), line(d, a)];
    this.curves.push(...sides);
    sides.forEach((side, i) =>
      this.rules.push(rule({ kind: i % 2 ? 'vertical' : 'horizontal', line: side.id })),
    );
    return [a, c];
  }

  into(sketch: SketchFeature): SketchFeature {
    return {
      ...sketch,
      points: [...sketch.points, ...this.points],
      curves: [...sketch.curves, ...this.curves],
      rules: [...sketch.rules, ...this.rules],
    };
  }
}

/** The middle of the circle through three places, unless they are in line. */
export function centreThrough([ax, ay]: Vec2, [bx, by]: Vec2, [cx, cy]: Vec2): Vec2 | undefined {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-6) return undefined;
  const [a, b, c] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
  return [
    (a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d,
    (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d,
  ];
}

/** What a tool has drawn after these clicks. The last one may be where the pointer is now. */
export function draw(tool: DrawTool, sketch: SketchFeature, clicks: Spot[]): Drawing {
  const draft = new Draft();
  const [first, second, third] = clicks;
  const unfinished = { sketch, hints: [], done: false, next: clicks };
  if (!second || !clean(between(first.at, second.at))) return unfinished;
  const isFlat = first.at.some((v, i) => !clean(v - second.at[i]));
  let next: Spot[] = [];

  if (tool === 'line') {
    const [from, to] = [draft.point(first), draft.point(second)];
    const drawnLine = line(from, to);
    draft.curves.push(drawnLine);
    const [dx, dy] = [0, 1].map((i) => Math.abs(second.at[i] - first.at[i]));
    if (dy < SAME_LEVEL) draft.hints.push(rule({ kind: 'horizontal', line: drawnLine.id }));
    if (dx < SAME_LEVEL) draft.hints.push(rule({ kind: 'vertical', line: drawnLine.id }));
    // Lines are drawn on from each other until one comes back to something that is there.
    if (!second.point) next = [{ at: second.at, point: to }];
  } else if (tool === 'corner') {
    if (isFlat) return unfinished;
    draft.rectangle(first, second);
  } else if (tool === 'centre') {
    if (isFlat) return unfinished;
    const other: Vec2 = [2 * first.at[0] - second.at[0], 2 * first.at[1] - second.at[1]];
    const [a, c] = draft.rectangle({ at: other }, second);
    const diagonal = line(a, c, true);
    draft.curves.push(diagonal);
    draft.rules.push(rule({ kind: 'middle', point: draft.point(first), line: diagonal.id }));
  } else if (tool === 'circle') {
    const id = newId();
    draft.curves.push({
      id, kind: 'circle', center: draft.point(first), radius: clean(between(first.at, second.at)),
    });
    if (second.point) draft.hints.push(rule({ kind: 'on', point: second.point, curve: id }));
  } else {
    // Until the third click, the arc is shown as the line between its ends.
    const centre = third && centreThrough(first.at, second.at, third.at);
    if (!centre) {
      draft.curves.push(line(draft.point(first), draft.point(second), true));
      return { ...unfinished, sketch: draft.into(sketch), done: false };
    }
    const [a, b] = [draft.point(first), draft.point(second)];
    const [[x1, y1], [x2, y2], [x3, y3]] = [first.at, second.at, third.at];
    const isLeft = (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1) > 0;
    const [from, to] = isLeft ? [b, a] : [a, b];
    draft.curves.push({ id: newId(), kind: 'arc', center: draft.point({ at: centre }), from, to });
  }
  return { sketch: draft.into(sketch), hints: draft.hints, done: true, next };
}

/** The place on a curve closest to another place. */
export function nearestOn(curve: Drawn, [x, y]: Vec2): Vec2 {
  if (curve.kind === 'line') {
    const [[x1, y1], [x2, y2]] = [curve.from, curve.to];
    const [dx, dy] = [x2 - x1, y2 - y1];
    const t = ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1);
    const along = Math.min(Math.max(t, 0), 1);
    return [x1 + along * dx, y1 + along * dy];
  }
  const { center, radius } = curve;
  const angle = Math.atan2(y - center[1], x - center[0]);
  if (curve.kind === 'arc') {
    const turn = (((angle - curve.start) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    if (turn > curve.sweep) {
      return between(curve.from, [x, y]) < between(curve.to, [x, y]) ? curve.from : curve.to;
    }
  }
  return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)];
}

/** How much of the reach a point may be further away than a curve and still be meant. */
const POINT_SHARE = 0.7;

/** The point or the curve within reach (mm) of a place, or only what is of one kind. */
export function findAt(sketch: SketchFeature, at: Vec2, reach: number, only?: 'point' | 'curve'): Spot | undefined {
  const places = placesOf(sketch);
  const points = [...places].map(([id, place]) => ({ id, place, gap: between(place, at) }));
  const curves = sketch.curves.map((c) => {
    const place = nearestOn(drawn(c, places), at);
    return { id: c.id, place, gap: between(place, at) };
  });
  const nearest = (list: typeof points) =>
    list.filter((o) => o.gap <= reach).sort((a, b) => a.gap - b.gap)[0];
  const point = only === 'curve' ? undefined : nearest(points);
  const curve = only === 'point' ? undefined : nearest(curves);
  // Ends lie on their curves, so a point wins unless the curve is clearly closer, as on a small circle.
  const isPoint = point && (!curve || point.gap - curve.gap <= reach * POINT_SHARE);
  if (isPoint) return { at: point.place, point: point.id };
  return curve && { at: curve.place, curve: curve.id };
}
