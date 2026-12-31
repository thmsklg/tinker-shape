import type { MeshAsset } from '../document/types';

/** Joins vertices with identical coordinates so triangle soups become connected meshes. */
export function weld(soup: ArrayLike<number>): MeshAsset {
  const ids = new Map<string, number>();
  const positions: number[] = [];
  const indices = new Uint32Array(soup.length / 3);
  for (let i = 0; i < soup.length; i += 3) {
    const key = `${soup[i]},${soup[i + 1]},${soup[i + 2]}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = ids.size;
      ids.set(key, id);
      positions.push(soup[i], soup[i + 1], soup[i + 2]);
    }
    indices[i / 3] = id;
  }
  return { positions: new Float32Array(positions), indices };
}
