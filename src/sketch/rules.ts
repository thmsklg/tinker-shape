import { newId } from '../document/factory';
import { between, curvePoints, drawn, middleOf, ORIGIN, placesOf } from '../document/sketch';
import { clean } from '../document/transform';
import type { Curve, Rule, SketchFeature, Vec2 } from '../document/types';

/** Constraints that can be put on what is picked. */
export type Constraint =
  | 'coincident' | 'horizontal' | 'vertical' | 'parallel' | 'perpendicular' | 'equal' | 'tangent';

export type Dimension = Extract<Rule, { value: number }>;

export const isDimension = (rule: Rule): rule is Dimension => 'value' in rule;

const isLine = (curve: Curve) => curve.kind === 'line';

/** What the picked ids stand for. */
function sorted(sketch: SketchFeature, picked: string[]) {
  const curves = sketch.curves.filter((c) => picked.includes(c.id));
  const places = placesOf(sketch);
  return {
    points: picked.filter((id) => places.has(id)),
    lines: curves.filter(isLine),
    rounds: curves.filter((c) => !isLine(c)),
    curves,
    places,
  };
}

const NEEDS: Record<Constraint, string> = {
  coincident: 'two points, or a point and a line or circle',
  horizontal: 'one or more lines',
  vertical: 'one or more lines',
  parallel: 'two or more lines',
  perpendicular: 'two lines',
  equal: 'two or more lines, or two or more circles and arcs',
  tangent: 'a line and a circle or arc, or two of those',
};

/** The sketch with a constraint on what is picked. Throws with what has to be picked first. */
export function constrained(sketch: SketchFeature, kind: Constraint, picked: string[]): SketchFeature {
  const { points, lines, rounds, curves } = sorted(sketch, picked);
  const add = (...rules: Rule[]) => ({ ...sketch, rules: [...sketch.rules, ...rules] });
  const pairs = (list: Curve[]) => list.slice(1).map((c): [string, string] => [list[0].id, c.id]);

  switch (kind) {
    case 'horizontal':
    case 'vertical':
      if (lines.length) return add(...lines.map((l): Rule => ({ id: newId(), kind, line: l.id })));
      break;
    case 'coincident':
      if (points.length === 2 && !curves.length) return joined(sketch, points[0], points[1]);
      if (points.length === 1 && curves.length === 1) {
        return add({ id: newId(), kind: 'on', point: points[0], curve: curves[0].id });
      }
      break;
    case 'tangent':
      if (curves.length === 2 && rounds.length) return add({ id: newId(), kind, of: pairs([...lines, ...rounds])[0] });
      break;
    case 'perpendicular':
      if (lines.length === 2) return add({ id: newId(), kind, of: pairs(lines)[0] });
      break;
    case 'parallel':
      if (lines.length > 1) return add(...pairs(lines).map((of): Rule => ({ id: newId(), kind, of })));
      break;
    case 'equal': {
      const alike = lines.length ? lines : rounds;
      if (alike.length > 1 && !(lines.length && rounds.length)) {
        return add(...pairs(alike).map((of): Rule => ({ id: newId(), kind, of })));
      }
    }
  }
  throw new Error(`Pick ${NEEDS[kind]} first.`);
}

/** Makes two points one. Curves that would shrink to nothing go. */
function joined(sketch: SketchFeature, a: string, b: string): SketchFeature {
  const [kept, gone] = b === ORIGIN.id ? [b, a] : [a, b];
  const renamed = JSON.parse(JSON.stringify(sketch).replaceAll(`"${gone}"`, `"${kept}"`)) as SketchFeature;
  const points = sketch.points.filter((p) => p.id !== gone);
  const shrunk = renamed.curves.filter((c) => c.kind !== 'circle' && c.from === c.to).map((c) => c.id);
  return without({ ...renamed, points }, shrunk);
}

const DIMENSION_NEEDS = 'Click a line, circle or arc, or two things to measure between.';

const turnBetween = (a: [Vec2, Vec2], b: [Vec2, Vec2]): number => {
  const [u, v] = [a, b].map(([from, to]) => Math.atan2(to[1] - from[1], to[0] - from[0]));
  const degrees = ((v - u) * 180) / Math.PI;
  return degrees - 360 * Math.round(degrees / 360);
};

/** Lines closer to parallel than this are measured by their distance (degrees). */
const PARALLEL = 0.01;

/** The dimension that measures what is picked, with the value it has now. */
export function dimensionFor(sketch: SketchFeature, picked: string[]): Dimension {
  const { points, lines, curves, places } = sorted(sketch, picked);
  const id = newId();
  const gap = (point: string, line: Curve): Dimension => {
    const { from, to } = drawn(line, places) as { from: Vec2; to: Vec2 };
    const [x, y] = places.get(point)!;
    const area = (to[0] - from[0]) * (y - from[1]) - (to[1] - from[1]) * (x - from[0]);
    return { id, kind: 'distance', point, line: line.id, value: Math.abs(area) / between(from, to) };
  };
  const length = (a: string, b: string): Dimension => ({
    id, kind: 'length', points: [a, b], value: between(places.get(a)!, places.get(b)!),
  });
  /** A circle is measured to from its centre. */
  const pointLike = [...points, ...curves.flatMap((c) => (c.kind === 'line' ? [] : [c.center]))];

  if (picked.length === 1) {
    const [curve] = curves;
    if (curve?.kind === 'line') return length(curve.from, curve.to);
    if (curve?.kind === 'circle') return { id, kind: 'diameter', curve: curve.id, value: 2 * curve.radius };
    if (curve) {
      return { id, kind: 'radius', curve: curve.id, value: between(places.get(curve.center)!, places.get(curve.from)!) };
    }
  }
  if (picked.length === 2) {
    if (pointLike.length === 2 && pointLike[0] !== pointLike[1]) return length(pointLike[0], pointLike[1]);
    if (pointLike.length === 1 && lines.length === 1) return gap(pointLike[0], lines[0]);
    if (lines.length === 2) {
      const [a, b] = lines.map((l) => drawn(l, places) as { from: Vec2; to: Vec2 });
      const value = turnBetween([a.from, a.to], [b.from, b.to]);
      const [first, second] = lines;
      if (Math.abs(value % 180) < PARALLEL && second.kind === 'line') return gap(second.from, first);
      return { id, kind: 'angle', of: [first.id, second.id], value };
    }
  }
  throw new Error(DIMENSION_NEEDS);
}

/** Where a dimension is written. */
export function dimensionPlace(sketch: SketchFeature, rule: Dimension): Vec2 | undefined {
  const places = placesOf(sketch);
  const middle = (a: Vec2, b: Vec2): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const curve = (id: string) => {
    const found = sketch.curves.find((c) => c.id === id);
    return found && drawn(found, places);
  };
  if (rule.kind === 'offset') {
    const [{ from, to }] = rule.pairs;
    const [a, b] = [curve(from), curve(to)];
    return a && b && middle(middleOf(a), middleOf(b));
  }
  if (rule.kind === 'length') {
    const [a, b] = rule.points.map((id) => places.get(id));
    return a && b && middle(a, b);
  }
  if (rule.kind === 'distance') {
    const [point, line] = [places.get(rule.point), curve(rule.line)];
    return point && line && middle(point, middleOf(line));
  }
  if (rule.kind === 'angle') {
    const [a, b] = rule.of.map(curve);
    return a && b && middle(middleOf(a), middleOf(b));
  }
  const round = curve(rule.curve);
  return round && middleOf(round);
}

/** The points that stay where they are when a dimension is given another value. */
export function anchorsOf(sketch: SketchFeature, rule: Dimension): string[] {
  if (rule.kind === 'length') return [rule.points[0]];
  if (rule.kind === 'offset') {
    const originals = new Set(rule.pairs.map((p) => p.from));
    return [...new Set(sketch.curves.filter((c) => originals.has(c.id)).flatMap(curvePoints))];
  }
  const id = rule.kind === 'distance' ? rule.line : rule.kind === 'angle' ? rule.of[0] : rule.curve;
  const curve = sketch.curves.find((c) => c.id === id);
  if (!curve) return [];
  if (curve.kind === 'line') return [curve.from, curve.to];
  // The rounding of a corner changes within its two lines, so those stay.
  const ends = curvePoints(curve);
  const beside = sketch.rules.flatMap((r) => (r.kind === 'tangent' && r.of.includes(curve.id) ? r.of : []));
  const lines = sketch.curves.filter((c) => c.kind === 'line' && beside.includes(c.id));
  const far = lines.flatMap(curvePoints).filter((p) => !ends.includes(p));
  return rule.kind === 'radius' && lines.length > 1 ? far : [curve.center];
}

/** How a dimension is written and typed. Angles turn one way or the other, but are shown without that. */
export const shownValue = (rule: Dimension) => clean(Math.abs(rule.value));

export const withValue = (sketch: SketchFeature, id: string, value: number): SketchFeature => ({
  ...sketch,
  rules: sketch.rules.map((r) =>
    r.id === id && isDimension(r) ? { ...r, value: r.value < 0 ? -value : value } : r,
  ),
});

/** Ids of everything a rule is about. */
function subjects(rule: Rule): string[] {
  if ('of' in rule) return rule.of;
  if (rule.kind === 'offset') return rule.pairs.flatMap((p) => [p.from, p.to]);
  if (rule.kind === 'length') return rule.points;
  if (rule.kind === 'on') return [rule.point, rule.curve];
  if (rule.kind === 'distance' || rule.kind === 'middle') return [rule.point, rule.line];
  return ['curve' in rule ? rule.curve : rule.line];
}

/** Takes out points, curves and rules, with everything that cannot be without them. */
export function without(sketch: SketchFeature, ids: string[]): SketchFeature {
  const gone = new Set(ids);
  const curves = sketch.curves.filter((c) => !gone.has(c.id) && !curvePoints(c).some((p) => gone.has(p)));
  const used = new Set(curves.flatMap(curvePoints));
  const tied = sketch.rules.flatMap((r) => (r.kind === 'middle' ? [r] : []));
  // The middle of a rectangle belongs to its diagonal rather than to a curve through it.
  tied.filter((r) => curves.some((c) => c.id === r.line)).forEach((r) => used.add(r.point));
  // A rounded corner is still there to measure from, where its two lines point.
  const held = sketch.rules.flatMap((r) => (r.kind === 'on' && curves.some((c) => c.id === r.curve) ? [r.point] : []));
  held.filter((id, i) => held.indexOf(id) !== i).forEach((id) => used.add(id));
  const points = sketch.points.filter((p) => used.has(p.id) && !gone.has(p.id));
  const left = new Set([ORIGIN.id, ...points.map((p) => p.id), ...curves.map((c) => c.id)]);
  const rules = sketch.rules.filter((r) => !gone.has(r.id) && subjects(r).every((id) => left.has(id)));
  const uses = sketch.uses?.filter((u) => left.has(u.curve));
  return { ...sketch, points, curves, rules, ...(sketch.uses && { uses: uses?.length ? uses : undefined }) };
}

const RULE_NAMES: Record<Exclude<Rule['kind'], Dimension['kind']>, string> = {
  horizontal: 'Horizontal',
  vertical: 'Vertical',
  parallel: 'Parallel',
  perpendicular: 'Perpendicular',
  equal: 'Equal',
  tangent: 'Tangent',
  on: 'Point on a curve',
  middle: 'In the middle',
};
const DIMENSION_NAMES: Record<Dimension['kind'], string> = {
  length: 'Length',
  distance: 'Distance',
  diameter: 'Diameter',
  radius: 'Radius',
  angle: 'Angle',
  offset: 'Offset',
};

export const ruleName = (rule: Rule) =>
  isDimension(rule) ? DIMENSION_NAMES[rule.kind] : RULE_NAMES[rule.kind];

/** A dimension as written in the drawing. */
export const dimensionText = (rule: Dimension) => {
  const value = Math.round(shownValue(rule) * 100) / 100;
  if (rule.kind === 'angle') return `${value}°`;
  return `${rule.kind === 'diameter' ? '⌀' : rule.kind === 'radius' ? 'R' : ''}${value}`;
};
