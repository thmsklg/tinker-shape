import type { Recipe } from '../document/features';
import type { MeshAsset } from '../document/types';

/** Only the imported meshes these recipes use, so no others are copied to the worker. */
export function recipeAssets(
  recipes: Recipe[],
  assets: Record<string, MeshAsset>,
): Record<string, MeshAsset> {
  const used: Record<string, MeshAsset> = {};
  const visit = ({ body, inputs }: Recipe) => {
    if (body.kind === 'mesh') used[body.assetId] = assets[body.assetId];
    inputs.forEach(visit);
  };
  recipes.forEach(visit);
  return used;
}
