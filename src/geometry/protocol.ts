import type { Recipe } from '../document/features';
import type { GroupLayout } from '../document/operations';
import type { GroupOp, MeshAsset } from '../document/types';
import type { Bounds, BodyMesh, NamedRecipe } from './evaluate';

export interface Requests {
  mesh: { params: { recipe: Recipe }; result: BodyMesh };
  bounds: { params: { recipe: Recipe }; result: Bounds };
  layout: { params: { op: GroupOp; inputs: Recipe[] }; result: GroupLayout | null };
  step: { params: { bodies: NamedRecipe[] }; result: string };
  textAspect: { params: { text: string }; result: number };
  isWatertight: { params: { asset: MeshAsset }; result: boolean };
}

export type Request = {
  [T in keyof Requests]: {
    id: number;
    type: T;
    assets: Record<string, MeshAsset>;
  } & Requests[T]['params'];
}[keyof Requests];

export type Response = { id: number; result?: unknown; error?: string };
