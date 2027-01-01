import {
  GcsWrapper, init_planegcs_module, SolveStatus, type Constraint, type SketchPrimitive,
} from '@salusoft89/planegcs';
import { between, curvePoints, drawn, middleOf, ORIGIN, placesOf } from '../document/sketch';
import { clean } from '../document/transform';
import type { Curve, OffsetPair, Rule, SketchFeature, Vec2 } from '../document/types';
import { heldPoints, isUsed } from '../document/usedEdges';
import { gapTo } from './edit';

export interface Solved {
  sketch: SketchFeature;
  /** In how many ways the drawing can still move; 0 when everything about it is settled. */
  freedom: number;
  /** Whether a rule says only what others say already. */
  redundant: boolean;
}

/** What is being dragged, and where to. Rules still win over it. */
export type Drag = { point: string; to: Vec2 } | { circle: string; radius: number };

const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** Moves the points of a sketch until all its rules are true, as little as it can. */
export class SketchSolver {
  private constructor(private gcs: GcsWrapper) {}

  /** `wasmUrl` is where the browser finds the solver; without it, it is looked for on disk. */
  static async load(wasmUrl?: string): Promise<SketchSolver> {
    const module = await init_planegcs_module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
    return new SketchSolver(new GcsWrapper(new module.GcsSystem(), module));
  }

  /** Undefined if the rules contradict each other. */
  solve(sketch: SketchFeature, drags: Drag[] = []): Solved | undefined {
    const first = this.run(sketch, drags);
    if (!first || !anyAcross(first.sketch)) return first;
    // For the solver a distance has no side, so after a large change a copy can end up on the wrong one.
    const again = this.run(movedAlong(sketch, first.sketch), drags);
    return again && !anyAcross(again.sketch) ? again : undefined;
  }

  private run(sketch: SketchFeature, drags: Drag[]): Solved | undefined {
    const { gcs } = this;
    gcs.clear_data();
    gcs.push_primitives_and_params([...shapes(sketch), ...conditions(sketch)]);
    const held = heldPoints(sketch);
    drags.forEach((drag, i) => {
      if ('circle' in drag) {
        if (isUsed(sketch, drag.circle)) return;
        const { circle, radius } = drag;
        gcs.push_primitive({ id: `pull${i}`, type: 'circle_radius', c_id: circle, radius, temporary: true });
      } else if (drag.point !== ORIGIN.id && !held.has(drag.point)) {
        const pull = { p_id: drag.point, temporary: true };
        gcs.push_primitive({ id: `pull${i}x`, type: 'coordinate_x', x: drag.to[0], ...pull });
        gcs.push_primitive({ id: `pull${i}y`, type: 'coordinate_y', y: drag.to[1], ...pull });
      }
    });
    const status = gcs.solve();
    if (status !== SolveStatus.Success && status !== SolveStatus.Converged) return undefined;
    if (gcs.has_gcs_conflicting_constraints()) return undefined;
    gcs.apply_solution();

    const found = gcs.sketch_index;
    const points = sketch.points.map(({ id }) => {
      const { x, y } = found.get_sketch_point(id);
      return { id, at: [clean(x), clean(y)] as Vec2 };
    });
    const curves = sketch.curves.map((curve): Curve =>
      curve.kind === 'circle' ? { ...curve, radius: clean(Math.abs(found.get_sketch_circle(curve.id).radius)) } : curve,
    );
    const solved = { ...sketch, points, curves };
    if (hasCollapsed(solved)) return undefined;
    return { sketch: solved, freedom: gcs.gcs.dof(), redundant: gcs.has_gcs_redundant_constraints() };
  }
}

const offsetPairs = (sketch: SketchFeature) => sketch.rules.flatMap((r) => (r.kind === 'offset' ? r.pairs : []));

/** Whether a line drawn at a distance from another is on the other side of it now. */
function anyAcross(sketch: SketchFeature): boolean {
  const places = placesOf(sketch);
  const shape = (id: string) => {
    const curve = sketch.curves.find((c) => c.id === id);
    return curve && drawn(curve, places);
  };
  return offsetPairs(sketch).some(({ from, to, side }) => {
    const [a, b] = [shape(from), shape(to)];
    return a?.kind === 'line' && !!b && gapTo(a, middleOf(b)) * side < 0;
  });
}

/** A sketch with the originals where they have gone, and their copies moved by as much. */
function movedAlong(before: SketchFeature, after: SketchFeature): SketchFeature {
  const [was, is] = [placesOf(before), new Map(placesOf(after))];
  const curves = new Map(before.curves.map((c) => [c.id, c]));
  for (const { from, to } of offsetPairs(before)) {
    const [a, b] = [curves.get(from), curves.get(to)];
    if (!a || !b) continue;
    const copies = curvePoints(b);
    curvePoints(a).forEach((point, i) => {
      if (copies[i] === point) return;
      const [start, now, copy] = [was.get(point)!, is.get(point)!, was.get(copies[i])!];
      is.set(copies[i], [0, 1].map((n) => copy[n] + now[n] - start[n]) as Vec2);
    });
  }
  return { ...after, points: after.points.map((p) => ({ ...p, at: is.get(p.id)! })) };
}

/** A drawing can also obey its rules by shrinking to nothing, which nobody means. */
function hasCollapsed(sketch: SketchFeature): boolean {
  const places = placesOf(sketch);
  return sketch.curves.some((curve) => {
    const shape = drawn(curve, places);
    return shape.kind === 'line' ? !clean(between(shape.from, shape.to)) : !clean(shape.radius);
  });
}

function shapes(sketch: SketchFeature): SketchPrimitive[] {
  const places = placesOf(sketch);
  const held = heldPoints(sketch);
  // Places are rounded, but the solver wants both ends of an arc it cannot move at the same distance.
  for (const curve of sketch.curves) {
    if (curve.kind !== 'arc' || !isUsed(sketch, curve.id)) continue;
    const [center, from, to] = curvePoints(curve).map((id) => places.get(id)!);
    const factor = between(center, from) / between(center, to);
    places.set(curve.to, center.map((c, i) => c + (to[i] - c) * factor) as Vec2);
  }
  return [
    ...[...places].map(([id, [x, y]]): SketchPrimitive => ({
      id, type: 'point', x, y, fixed: id === ORIGIN.id || held.has(id),
    })),
    ...sketch.curves.flatMap((curve): SketchPrimitive[] => {
      const { id } = curve;
      if (curve.kind === 'line') return [{ id, type: 'line', p1_id: curve.from, p2_id: curve.to }];
      if (curve.kind === 'circle') {
        const circle: SketchPrimitive = { id, type: 'circle', c_id: curve.center, radius: curve.radius };
        return isUsed(sketch, id)
          ? [circle, { id: `${id}-size`, type: 'circle_radius', c_id: id, radius: curve.radius }]
          : [circle];
      }
      const shape = drawn(curve, places);
      if (shape.kind !== 'arc') return [];
      return [
        {
          id, type: 'arc', c_id: curve.center, start_id: curve.from, end_id: curve.to,
          radius: shape.radius, start_angle: shape.start, end_angle: shape.start + shape.sweep,
        },
        { id: `${id}-ends`, type: 'arc_rules', a_id: id },
      ];
    }),
  ];
}

const conditions = (sketch: SketchFeature): Constraint[] => {
  const curveOf = new Map(sketch.curves.map((c) => [c.id, c]));
  return sketch.rules.flatMap((rule) => condition(rule, (id) => curveOf.get(id)) ?? []).flat();
};

type Round = Exclude<Curve, { kind: 'line' }>;

/** What a rule means to the solver; nothing if a curve it is about is gone. */
function condition(rule: Rule, curveOf: (id: string) => Curve | undefined): Constraint | Constraint[] | undefined {
  const { id } = rule;
  switch (rule.kind) {
    case 'horizontal':
      return { id, type: 'horizontal_l', l_id: rule.line };
    case 'vertical':
      return { id, type: 'vertical_l', l_id: rule.line };
    case 'parallel':
      return { id, type: 'parallel', l1_id: rule.of[0], l2_id: rule.of[1] };
    case 'perpendicular':
      return { id, type: 'perpendicular_ll', l1_id: rule.of[0], l2_id: rule.of[1] };
    case 'angle':
      return { id, type: 'l2l_angle_ll', l1_id: rule.of[0], l2_id: rule.of[1], angle: radians(rule.value) };
    case 'length':
      return { id, type: 'p2p_distance', p1_id: rule.points[0], p2_id: rule.points[1], distance: rule.value };
    case 'distance':
      return { id, type: 'p2l_distance', p_id: rule.point, l_id: rule.line, distance: rule.value };
    case 'diameter':
      return { id, type: 'circle_diameter', c_id: rule.curve, diameter: rule.value };
    case 'radius':
      return { id, type: 'arc_radius', a_id: rule.curve, radius: rule.value };
    case 'middle':
      return [
        { id, type: 'point_on_line_pl', p_id: rule.point, l_id: rule.line },
        { id: `${id}-half`, type: 'point_on_perp_bisector_pl', p_id: rule.point, l_id: rule.line },
      ];
    case 'offset':
      return rule.pairs.flatMap((pair, i) => offset(`${id}-${i}`, pair, rule.value, curveOf));
    case 'on': {
      const curve = curveOf(rule.curve);
      if (curve?.kind === 'line') return { id, type: 'point_on_line_pl', p_id: rule.point, l_id: curve.id };
      if (curve?.kind === 'circle') return { id, type: 'point_on_circle', p_id: rule.point, c_id: curve.id };
      return curve && { id, type: 'point_on_arc', p_id: rule.point, a_id: curve.id };
    }
    case 'equal':
    case 'tangent': {
      const [a, b] = rule.of.map(curveOf);
      if (!a || !b) return undefined;
      return rule.kind === 'equal' ? equal(id, a, b) : tangent(id, a, b);
    }
  }
}

/**
 * A curve at a distance from another. Where neighbours run on smoothly, the end of the arc says
 * where the line ends, so there the line itself needs less.
 */
function offset(
  id: string,
  { from, to, side, ends = [] }: OffsetPair,
  distance: number,
  curveOf: (id: string) => Curve | undefined,
): Constraint[] {
  const [a, b] = [curveOf(from), curveOf(to)];
  if (!a || !b) return [];
  if (a.kind === 'line' && b.kind === 'line') {
    const smooth = ends.filter(Boolean).length;
    return [
      ...(smooth < 2 ? [{ id, type: 'parallel', l1_id: a.id, l2_id: b.id } as const] : []),
      ...(smooth < 1 ? [{ id: `${id}-gap`, type: 'p2l_distance', p_id: b.from, l_id: a.id, distance } as const] : []),
    ];
  }
  if (a.kind === 'line' || b.kind === 'line') return [];
  const param = (curve: string, prop: string) => ({ o_id: curve, prop }) as { o_id: string; prop: 'radius' };
  return [
    { id, type: 'difference', param1: param(a.id, 'radius'), param2: param(b.id, 'radius'), difference: side * distance },
    ...(['start_angle', 'end_angle'] as const).flatMap((angle, i): Constraint[] =>
      ends[i] ? [{ id: `${id}-${angle}`, type: 'equal', param1: param(a.id, angle), param2: param(b.id, angle) }] : [],
    ),
  ];
}

function equal(id: string, a: Curve, b: Curve): Constraint | undefined {
  if (a.kind === 'line' || b.kind === 'line') {
    return a.kind === b.kind ? { id, type: 'equal_length', l1_id: a.id, l2_id: b.id } : undefined;
  }
  if (a.kind === 'circle') {
    return b.kind === 'circle'
      ? { id, type: 'equal_radius_cc', c1_id: a.id, c2_id: b.id }
      : { id, type: 'equal_radius_ca', c1_id: a.id, a2_id: b.id };
  }
  return b.kind === 'circle' ? equal(id, b, a) : { id, type: 'equal_radius_aa', a1_id: a.id, a2_id: b.id };
}

function tangent(id: string, a: Curve, b: Curve): Constraint | undefined {
  if (a.kind === 'line') return b.kind === 'line' ? undefined : tangentLine(id, a, b);
  if (b.kind === 'line') return tangentLine(id, b, a);
  const shared = curvePoints(a).slice(1).find((end) => curvePoints(b).slice(1).includes(end));
  // Where two arcs meet, they run on smoothly if that point is in line with both centres.
  if (shared) return { id, type: 'point_on_line_ppp', p_id: shared, lp1_id: a.center, lp2_id: b.center };
  if (a.kind === 'circle') {
    return b.kind === 'circle'
      ? { id, type: 'tangent_cc', c1_id: a.id, c2_id: b.id }
      : { id, type: 'tangent_ca', c_id: a.id, a_id: b.id };
  }
  return b.kind === 'circle' ? tangent(id, b, a) : { id, type: 'tangent_aa', a1_id: a.id, a2_id: b.id };
}

function tangentLine(id: string, line: Extract<Curve, { kind: 'line' }>, round: Round): Constraint {
  if (round.kind === 'circle') return { id, type: 'tangent_lc', l_id: line.id, c_id: round.id };
  const shared = [round.from, round.to].find((end) => end === line.from || end === line.to);
  if (!shared) return { id, type: 'tangent_la', l_id: line.id, a_id: round.id };
  // Where they meet, only the direction is left to settle: square to the radius.
  return {
    id, type: 'perpendicular_pppp',
    l1p1_id: round.center, l1p2_id: shared, l2p1_id: line.from, l2p2_id: line.to,
  };
}
