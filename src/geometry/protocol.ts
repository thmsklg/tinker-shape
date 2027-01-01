import type { Recipe } from '../document/features';
import type { FlatFace } from '../document/settle';
import type { EdgeShape } from '../document/usedEdges';
import type { Box, EdgeRef, FaceRef, MeshAsset } from '../document/types';
import type { Bounds, BodyMesh, NamedRecipe } from './evaluate';

export interface Requests {
  mesh: { params: { recipe: Recipe }; result: BodyMesh };
  bounds: { params: { recipe: Recipe }; result: Bounds };
  box: { params: { recipe: Recipe }; result: Box | null };
  face: { params: { recipe: Recipe; face: FaceRef }; result: FlatFace | null };
  edge: { params: { recipe: Recipe; edge: EdgeRef }; result: EdgeShape | null };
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
