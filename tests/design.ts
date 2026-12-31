import { createEdgeFeature, createPrimitive } from '../src/document/factory';
import { findBody, recipeFor } from '../src/document/features';
import { mapBodies } from '../src/document/operations';
import { boundsOf } from '../src/document/transform';
import {
  emptyDoc, type Body, type Doc, type EdgeRef, type EdgeStyle, type GroupOp, type Vec3,
} from '../src/document/types';
import type { Evaluator } from '../src/geometry/evaluate';

export const box = (size: Vec3, position: Vec3 = [0, 0, 0], hole = false): Body => ({
  ...createPrimitive('box', position),
  size,
  hole,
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

  group(op: GroupOp, ids: string[]): string {
    const { center, size } = this.layout(op, ids)!;
    const recentred = mapBodies(ids, (b) => ({
      ...b,
      position: b.position.map((p, i) => p - center[i]) as Vec3,
    }))(this.doc);
    const group: Body = {
      ...createPrimitive('box', center), kind: 'group', op, inputs: ids, size, naturalSize: size,
    };
    this.doc = { ...recentred, features: [...recentred.features, group] };
    return group.id;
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
  layout = (op: GroupOp, ids: string[]) =>
    this.evaluator.layout(op, ids.map((id) => recipeFor(this.doc, id)), this.doc.assets);
  mesh = (id: string) => this.evaluator.mesh(recipeFor(this.doc, id), this.doc.assets);
  volume = (id: string) => this.evaluator.volume(recipeFor(this.doc, id), this.doc.assets);

  sizeOf(id: string): number[] {
    const { min, max } = boundsOf(this.mesh(id).positions);
    return max.sub(min).toArray();
  }
}
