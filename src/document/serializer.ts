import { isBody } from './features';
import { isLegacy, migrateLegacy } from './legacy';
import { emptyDoc, type Doc, type MeshAsset } from './types';

const FORMAT = 'knubbel';
/** What the app was called before. */
const OLD_FORMAT = 'tinker-shape';
/**
 * 2 added transforms, 3 sketches and extrusions, 4 everything else made from sketches, shells,
 * drafts, patterns and variables, 5 more ready-made shapes, such as threads and gears. Older files
 * need no change: what they lack is measured when needed.
 */
const VERSION = 5;

/** Drops mesh data that no feature refers to any more. */
export function pruneAssets({ features, assets, ...others }: Doc): Doc {
  const used = features.flatMap((f) => (isBody(f) && f.kind === 'mesh' ? [f.assetId] : []));
  return { ...others, features, assets: Object.fromEntries(used.map((id) => [id, assets[id]])) };
}

export function serialize(name: string, doc: Doc, extra: object = {}): string {
  const { features, assets, variables } = pruneAssets(doc);
  return JSON.stringify({
    format: FORMAT,
    version: VERSION,
    ...extra,
    name,
    variables,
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
    if ((data?.format !== FORMAT && data?.format !== OLD_FORMAT) || !Array.isArray(data.features)) {
      throw new Error('Not a Knubbel project file');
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
      ...(Array.isArray(data.variables) && { variables: data.variables }),
    },
  };
}
