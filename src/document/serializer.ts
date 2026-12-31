import { isBody } from './features';
import { isLegacy, migrateLegacy } from './legacy';
import { emptyDoc, type Doc, type MeshAsset } from './types';

const FORMAT = 'tinker-shape';
const VERSION = 1;

/** Drops mesh data that no feature refers to any more. */
export function pruneAssets({ features, assets }: Doc): Doc {
  const used = features.flatMap((f) => (isBody(f) && f.kind === 'mesh' ? [f.assetId] : []));
  return { features, assets: Object.fromEntries(used.map((id) => [id, assets[id]])) };
}

export function serialize(name: string, doc: Doc, extra: object = {}): string {
  const { features, assets } = pruneAssets(doc);
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    ...extra,
    name,
    features,
    assets: Object.fromEntries(
      Object.entries(assets).map(([id, a]) => [
        id,
        { positions: Array.from(a.positions), indices: Array.from(a.indices) },
      ]),
    ),
  });
}

export function deserialize(text: string): { name: string; doc: Doc } {
  const data = JSON.parse(text);
  const legacy = isLegacy(data);
  if (!legacy) {
    if (data?.format !== FORMAT || !Array.isArray(data.features)) {
      throw new Error('Not a TinkerShape project file');
    }
    if (data.version > VERSION) throw new Error('This project was saved by a newer version');
  }
  const assets = Object.entries<{ positions: number[]; indices: number[] }>(data.assets ?? {}).map(
    ([id, a]): [string, MeshAsset] => [
      id,
      { positions: new Float32Array(a.positions), indices: new Uint32Array(a.indices) },
    ],
  );
  return {
    name: String(data.name ?? 'Untitled'),
    doc: {
      ...emptyDoc(),
      features: legacy ? migrateLegacy(data.nodes) : data.features,
      assets: Object.fromEntries(assets),
    },
  };
}
