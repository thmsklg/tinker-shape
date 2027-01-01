import { createEdgeFeature, createPrimitive } from '../src/document/factory';
import { findBody, recipeFor } from '../src/document/features';
import { mapBodies, refitGroup, withGroup } from '../src/document/operations';
import { settled, type Measure } from '../src/document/settle';
import { boundsOf } from '../src/document/transform';
import {
  emptyDoc, type Body, type Doc, type EdgeRef, type EdgeStyle, type GroupOp, type Repeat,
  type Vec3,
} from '../src/document/types';
import type { Evaluator } from '../src/geometry/evaluate';
import { SketchSolver } from '../src/sketch/solver';

export const box = (size: Vec3, position: Vec3 = [0, 0, 0], hole = false): Body => ({
  ...createPrimitive('box', position),
  size,
  hole,
});

let solver: Promise<SketchSolver> | undefined;

export const measureWith = (evaluator: Evaluator): Measure => ({
  box: async (recipe, assets) => evaluator.box(recipe, assets),
  face: async (recipe, face, assets) => evaluator.face(recipe, face, assets),
  edge: async (recipe, edge, assets) => evaluator.edge(recipe, edge, assets),
  solve: async (sketch) => (await (solver ??= SketchSolver.load())).solve(sketch)?.sketch,
});

/** A small design under test, with the same steps the app takes. */
export class Design {
  doc: Doc;

  constructor(private evaluator: Evaluator, ...bodies: Body[]) {
    this.doc = { ...emptyDoc(), features: bodies };
  }

  add(...bodies: Body[]): void {
    this.doc = { ...this.doc, features: [...this.doc.features, ...bodies] };
  }

  group(op: GroupOp, ids: string[], repeat?: Repeat): string {
    const { doc, id } = withGroup(this.doc, { op, inputs: ids, name: 'Group', repeat });
    this.doc = refitGroup(doc, id, this.box(id, doc)!);
    return id;
  }

  /** What the app does after every change: measures again what has gone out of date. */
  async settle(before?: Doc): Promise<void> {
    this.doc = await settled(this.doc, measureWith(this.evaluator), { before });
  }

  round(target: string, amount: number, edges: 'all' | EdgeRef[] = 'all', style: EdgeStyle = 'round') {
    const feature = createEdgeFeature(target, edges, amount, style);
    this.doc = { ...this.doc, features: [...this.doc.features, feature] };
    return feature.id;
  }

  change(id: string, patch: Partial<Body>): void {
    this.doc = mapBodies([id], (b) => ({ ...b, ...patch }) as Body)(this.doc);
  }

  body = (id: string) => findBody(this.doc, id)!;
  box = (id: string, doc = this.doc) => this.evaluator.box(recipeFor(doc, id), doc.assets);
  mesh = (id: string) => this.evaluator.mesh(recipeFor(this.doc, id), this.doc.assets);
  volume = (id: string) => this.evaluator.volume(recipeFor(this.doc, id), this.doc.assets);

  sizeOf(id: string): number[] {
    const { min, max } = boundsOf(this.mesh(id).positions);
    return max.sub(min).toArray();
  }
}
