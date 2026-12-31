import { strFromU8, unzipSync } from 'fflate';
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { MeshAsset } from '../../document/types';
import { weld } from '../weld';

export interface ImportedMesh extends MeshAsset {
  name: string;
}

function fromSTL(bytes: Uint8Array, name: string): ImportedMesh[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = bytes.length >= 84 ? view.getUint32(80, true) : 0;
  const soup: number[] = [];
  if (bytes.length === 84 + count * 50) {
    for (let t = 0; t < count; t++) {
      for (let k = 0; k < 9; k++) soup.push(view.getFloat32(84 + t * 50 + 12 + k * 4, true));
    }
  } else {
    for (const m of strFromU8(bytes).matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) {
      soup.push(Number(m[1]), Number(m[2]), Number(m[3]));
    }
  }
  return [{ name, ...weld(soup) }];
}

function fromOBJ(bytes: Uint8Array, name: string): ImportedMesh[] {
  const vertices: number[][] = [];
  const objects: { name: string; soup: number[] }[] = [{ name, soup: [] }];
  for (const line of strFromU8(bytes).split('\n')) {
    const [tag, ...rest] = line.trim().split(/\s+/);
    if (tag === 'v') vertices.push(rest.slice(0, 3).map(Number));
    else if (tag === 'o') objects.push({ name: rest.join(' ') || name, soup: [] });
    else if (tag === 'f') {
      const face = rest.map((part) => {
        const i = parseInt(part, 10);
        const vertex = vertices[i < 0 ? vertices.length + i : i - 1];
        if (!vertex) throw new Error(`OBJ face refers to missing vertex ${part}`);
        return vertex;
      });
      const { soup } = objects[objects.length - 1];
      for (let k = 1; k + 1 < face.length; k++) soup.push(...face[0], ...face[k], ...face[k + 1]);
    }
  }
  return objects.filter((o) => o.soup.length).map((o) => ({ name: o.name, ...weld(o.soup) }));
}

const attributes = (tag: string): Record<string, string> =>
  Object.fromEntries([...tag.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]));

/** 3MF stores a 4x3 row-major matrix acting on row vectors. */
function matrix3MF(text?: string): Matrix4 {
  if (!text) return new Matrix4();
  const m = text.trim().split(/\s+/).map(Number);
  return new Matrix4().set(
    m[0], m[3], m[6], m[9],
    m[1], m[4], m[7], m[10],
    m[2], m[5], m[8], m[11],
    0, 0, 0, 1,
  );
}

const UNIT_MM: Record<string, number> = {
  micron: 0.001,
  millimeter: 1,
  centimeter: 10,
  inch: 25.4,
  foot: 304.8,
  meter: 1000,
};

function from3MF(bytes: Uint8Array, fallback: string): ImportedMesh[] {
  const files = unzipSync(bytes);
  const path = Object.keys(files).find((f) => f.toLowerCase().endsWith('3dmodel.model'));
  if (!path) throw new Error('Not a 3MF file: no 3D model part');
  const xml = strFromU8(files[path]);
  const unit = UNIT_MM[/<model\b[^>]*\bunit="(\w+)"/.exec(xml)?.[1] ?? 'millimeter'] ?? 1;

  const objects = new Map<string, { name: string; body: string }>();
  for (const m of xml.matchAll(/<object\b([^>]*)>([\s\S]*?)<\/object>/g)) {
    const a = attributes(m[1]);
    objects.set(a.id, { name: a.name ?? fallback, body: m[2] });
  }

  const collect = (id: string, matrix: Matrix4, soup: number[], depth = 0) => {
    const object = objects.get(id);
    if (!object) throw new Error(`3MF object ${id} is missing (multi-part files are unsupported)`);
    if (depth > 16) throw new Error('3MF components are nested too deeply');
    const points = [...object.body.matchAll(/<vertex\b([^>]*)\/>/g)].map((m) => {
      const a = attributes(m[1]);
      return new Vector3(Number(a.x), Number(a.y), Number(a.z)).applyMatrix4(matrix);
    });
    for (const m of object.body.matchAll(/<triangle\b([^>]*)\/>/g)) {
      const a = attributes(m[1]);
      for (const i of [a.v1, a.v2, a.v3]) {
        const p = points[Number(i)];
        soup.push(p.x * unit, p.y * unit, p.z * unit);
      }
    }
    for (const m of object.body.matchAll(/<component\b([^>]*)\/>/g)) {
      const a = attributes(m[1]);
      collect(a.objectid, matrix.clone().multiply(matrix3MF(a.transform)), soup, depth + 1);
    }
  };

  return [...xml.matchAll(/<item\b([^>]*?)\/?>/g)].map((m) => {
    const a = attributes(m[1]);
    const soup: number[] = [];
    collect(a.objectid, matrix3MF(a.transform), soup);
    return { name: objects.get(a.objectid)!.name, ...weld(soup) };
  });
}

function fromGLB(bytes: Uint8Array, fallback: string): ImportedMesh[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67) {
    throw new Error('Not a binary glTF (GLB) file');
  }
  const jsonLength = view.getUint32(12, true);
  const gltf = JSON.parse(strFromU8(bytes.subarray(20, 20 + jsonLength)));
  const binStart = 20 + jsonLength + 8;

  const read = (index: number): number[] => {
    const accessor = gltf.accessors[index];
    const bufferView = gltf.bufferViews[accessor.bufferView];
    if (!bufferView || accessor.sparse) throw new Error('Unsupported GLB accessor');
    const width = accessor.type === 'VEC3' ? 3 : 1;
    const size = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }[accessor.componentType as 5121];
    if (!size) throw new Error('Unsupported GLB component type');
    const stride = bufferView.byteStride ?? size * width;
    const start = binStart + (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
    const out: number[] = [];
    for (let i = 0; i < accessor.count; i++) {
      for (let k = 0; k < width; k++) {
        const at = start + i * stride + k * size;
        out.push(
          accessor.componentType === 5126
            ? view.getFloat32(at, true)
            : size === 4
              ? view.getUint32(at, true)
              : size === 2
                ? view.getUint16(at, true)
                : view.getUint8(at),
        );
      }
    }
    return out;
  };

  const results: ImportedMesh[] = [];
  const visit = (index: number, parent: Matrix4) => {
    const node = gltf.nodes[index];
    const local = node.matrix
      ? new Matrix4().fromArray(node.matrix)
      : new Matrix4().compose(
          new Vector3(...((node.translation ?? [0, 0, 0]) as [number, number, number])),
          new Quaternion(...((node.rotation ?? [0, 0, 0, 1]) as [number, number, number, number])),
          new Vector3(...((node.scale ?? [1, 1, 1]) as [number, number, number])),
        );
    const world = parent.clone().multiply(local);
    if (node.mesh !== undefined) {
      const soup: number[] = [];
      for (const primitive of gltf.meshes[node.mesh].primitives) {
        if ((primitive.mode ?? 4) !== 4) continue;
        const positions = read(primitive.attributes.POSITION);
        const indices =
          primitive.indices === undefined
            ? positions.map((_, i) => i).slice(0, positions.length / 3)
            : read(primitive.indices);
        for (const i of indices) {
          const p = new Vector3().fromArray(positions, i * 3).applyMatrix4(world);
          // Back from Y-up metres to Z-up millimetres.
          soup.push(p.x * 1000, -p.z * 1000, p.y * 1000);
        }
      }
      if (soup.length) results.push({ name: node.name ?? fallback, ...weld(soup) });
    }
    for (const child of node.children ?? []) visit(child, world);
  };
  for (const root of gltf.scenes[gltf.scene ?? 0].nodes) visit(root, new Matrix4());
  return results;
}

const importers = { stl: fromSTL, obj: fromOBJ, '3mf': from3MF, glb: fromGLB };

export const IMPORT_EXTENSIONS = Object.keys(importers).map((e) => `.${e}`);

export function importMeshes(filename: string, bytes: Uint8Array): ImportedMesh[] {
  const dot = filename.lastIndexOf('.');
  const extension = filename.slice(dot + 1).toLowerCase() as keyof typeof importers;
  if (!(extension in importers)) throw new Error(`Unsupported file type: ${filename}`);
  const meshes = importers[extension](bytes, filename.slice(0, dot)).filter((m) => m.indices.length);
  if (!meshes.length) throw new Error(`No triangles found in ${filename}`);
  return meshes;
}
