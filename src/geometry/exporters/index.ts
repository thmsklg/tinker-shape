import { strToU8, zipSync } from 'fflate';

export interface ExportObject {
  name: string;
  /** "#rrggbb" */
  color: string;
  /** World coordinates, millimetres, Z up. */
  positions: Float32Array;
  indices: Uint32Array;
}

export type ExportFormat = 'stl' | 'obj' | '3mf' | 'glb';

function toSTL(objects: ExportObject[]): Uint8Array {
  const triangles = objects.reduce((n, o) => n + o.indices.length / 3, 0);
  const view = new DataView(new ArrayBuffer(84 + triangles * 50));
  view.setUint32(80, triangles, true);
  let offset = 84;
  for (const { positions, indices } of objects) {
    for (let t = 0; t < indices.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => {
        const i = indices[t + k] * 3;
        return [positions[i], positions[i + 1], positions[i + 2]];
      });
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const length = Math.hypot(...n) || 1;
      for (const value of [...n.map((x) => x / length), ...a, ...b, ...c]) {
        view.setFloat32(offset, value, true);
        offset += 4;
      }
      offset += 2;
    }
  }
  return new Uint8Array(view.buffer);
}

function toOBJ(objects: ExportObject[]): Uint8Array {
  const lines = ['# TinkerShape, units: mm'];
  let base = 1;
  objects.forEach(({ name, positions, indices }, n) => {
    lines.push(`o ${name.replace(/\s+/g, '_')}_${n + 1}`);
    for (let i = 0; i < positions.length; i += 3) {
      lines.push(`v ${positions[i]} ${positions[i + 1]} ${positions[i + 2]}`);
    }
    for (let t = 0; t < indices.length; t += 3) {
      lines.push(`f ${indices[t] + base} ${indices[t + 1] + base} ${indices[t + 2] + base}`);
    }
    base += positions.length / 3;
  });
  return strToU8(lines.join('\n') + '\n');
}

const escapeXml = (s: string) =>
  s.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

function to3MF(objects: ExportObject[]): Uint8Array {
  const materials = objects
    .map((o) => `<base name="${escapeXml(o.name)}" displaycolor="${o.color.toUpperCase()}"/>`)
    .join('');
  const meshes = objects
    .map((o, n) => {
      const vertices: string[] = [];
      for (let i = 0; i < o.positions.length; i += 3) {
        vertices.push(
          `<vertex x="${o.positions[i]}" y="${o.positions[i + 1]}" z="${o.positions[i + 2]}"/>`,
        );
      }
      const triangles: string[] = [];
      for (let t = 0; t < o.indices.length; t += 3) {
        triangles.push(
          `<triangle v1="${o.indices[t]}" v2="${o.indices[t + 1]}" v3="${o.indices[t + 2]}"/>`,
        );
      }
      return `<object id="${n + 2}" type="model" name="${escapeXml(o.name)}" pid="1" pindex="${n}"><mesh><vertices>${vertices.join('')}</vertices><triangles>${triangles.join('')}</triangles></mesh></object>`;
    })
    .join('');
  const items = objects.map((_, n) => `<item objectid="${n + 2}"/>`).join('');
  const header = '<?xml version="1.0" encoding="UTF-8"?>';
  return zipSync({
    '[Content_Types].xml': strToU8(
      `${header}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`,
    ),
    '_rels/.rels': strToU8(
      `${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`,
    ),
    '3D/3dmodel.model': strToU8(
      `${header}<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><basematerials id="1">${materials}</basematerials>${meshes}</resources><build>${items}</build></model>`,
    ),
  });
}

/** sRGB hex to the linear colour values glTF expects. */
const linear = (hex: string) =>
  [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });

function toGLB(objects: ExportObject[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  let byteLength = 0;
  const addView = (data: Float32Array | Uint32Array, target: number) => {
    chunks.push(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
    bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: data.byteLength, target });
    byteLength += data.byteLength;
    return bufferViews.length - 1;
  };

  const meshes = objects.map((o, n) => {
    // glTF is Y up and measured in metres.
    const positions = new Float32Array(o.positions.length);
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = o.positions[i] / 1000;
      positions[i + 1] = o.positions[i + 2] / 1000;
      positions[i + 2] = -o.positions[i + 1] / 1000;
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a], positions[i + a]);
        max[a] = Math.max(max[a], positions[i + a]);
      }
    }
    accessors.push({
      bufferView: addView(positions, 34962),
      componentType: 5126,
      count: positions.length / 3,
      type: 'VEC3',
      min,
      max,
    });
    accessors.push({
      bufferView: addView(o.indices, 34963),
      componentType: 5125,
      count: o.indices.length,
      type: 'SCALAR',
    });
    return {
      name: o.name,
      primitives: [{ attributes: { POSITION: n * 2 }, indices: n * 2 + 1, material: n }],
    };
  });

  const json = strToU8(
    JSON.stringify({
      asset: { version: '2.0', generator: 'TinkerShape' },
      scene: 0,
      scenes: [{ nodes: objects.map((_, i) => i) }],
      nodes: objects.map((o, i) => ({ name: o.name, mesh: i })),
      meshes,
      materials: objects.map((o) => ({
        pbrMetallicRoughness: {
          baseColorFactor: [...linear(o.color), 1],
          metallicFactor: 0,
          roughnessFactor: 0.7,
        },
      })),
      accessors,
      bufferViews,
      buffers: [{ byteLength }],
    }),
  );

  const jsonLength = Math.ceil(json.length / 4) * 4;
  const out = new Uint8Array(12 + 8 + jsonLength + 8 + byteLength);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, out.length, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jsonLength);
  out.set(json, 20);
  let offset = 20 + jsonLength;
  view.setUint32(offset, byteLength, true);
  view.setUint32(offset + 4, 0x004e4942, true);
  offset += 8;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export const exporters: Record<ExportFormat, (objects: ExportObject[]) => Uint8Array> = {
  stl: toSTL,
  obj: toOBJ,
  '3mf': to3MF,
  glb: toGLB,
};
