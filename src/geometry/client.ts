import { recipeKey, type Recipe } from '../document/features';
import type { Body, MeshAsset } from '../document/types';
import type { BodyMesh } from './evaluate';
import { recipeAssets } from './recipeAssets';
import type { Requests, Response } from './protocol';

type Assets = Record<string, MeshAsset>;

let worker: Worker | undefined;
let nextId = 0;
const pending = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<Response>) => {
      const request = pending.get(data.id);
      pending.delete(data.id);
      if (data.error !== undefined) request?.reject(new Error(data.error));
      else request?.resolve(data.result);
    };
    worker.onerror = (event) => {
      for (const request of pending.values()) request.reject(new Error(event.message));
      pending.clear();
      worker = undefined;
    };
  }
  return worker;
}

export function call<T extends keyof Requests>(
  type: T,
  params: Requests[T]['params'],
  assets: Assets = {},
): Promise<Requests[T]['result']> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    getWorker().postMessage({ id, type, assets, ...params });
  });
}

const CACHE_LIMIT = 500;
const cache = new Map<string, Promise<BodyMesh>>();

/** The triangles of a body in its own coordinates. Asking again for the same shape is free. */
export function getMesh(recipe: Recipe, assets: Assets): Promise<BodyMesh> {
  const key = recipeKey(recipe);
  let mesh = cache.get(key);
  if (!mesh) {
    // Imported meshes that are not watertight cannot go through the kernel; show them as-is.
    mesh = call('mesh', { recipe }, recipeAssets([recipe], assets)).catch((error) => {
      const { body } = recipe;
      if (body.kind === 'mesh') return scaledAsset(assets[body.assetId], body);
      cache.delete(key);
      throw error;
    });
    cache.set(key, mesh);
    if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value!);
  }
  return mesh;
}

function scaledAsset(asset: MeshAsset, { size, mirror }: Body): BodyMesh {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  asset.positions.forEach((v, i) => {
    min[i % 3] = Math.min(min[i % 3], v);
    max[i % 3] = Math.max(max[i % 3], v);
  });
  const positions = asset.positions.map((v, i) => {
    const a = i % 3;
    const sign = mirror?.[a] ? -1 : 1;
    return (v - (min[a] + max[a]) / 2) * sign * (size[a] / (max[a] - min[a] || 1));
  });
  // An odd number of flips turns the triangles inside out, so reverse their winding.
  const indices = asset.indices.slice();
  if ((mirror?.filter(Boolean).length ?? 0) % 2) {
    for (let t = 0; t < indices.length; t += 3) {
      [indices[t + 1], indices[t + 2]] = [indices[t + 2], indices[t + 1]];
    }
  }
  return { positions, indices, problems: [] };
}
