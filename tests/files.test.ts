import { beforeAll, describe, expect, it } from 'vitest';
import { createPrimitive } from '../src/document/factory';
import { deserialize, serialize } from '../src/document/serializer';
import { boundsOf } from '../src/document/transform';
import type { Body } from '../src/document/types';
import { Evaluator, type Kernels } from '../src/geometry/evaluate';
import { exporters, type ExportFormat, type ExportObject } from '../src/geometry/exporters';
import { importMeshes } from '../src/geometry/importers';
import { meshToManifold } from '../src/geometry/mesh';
import { weld } from '../src/geometry/weld';
import { box, Design } from './design';
import { loadKernels } from './kernel';

let kernels: Kernels;
let objects: ExportObject[];
beforeAll(async () => {
  kernels = await loadKernels();
  const body = box([10, 20, 30]);
  const { positions, indices } = new Design(new Evaluator(kernels), body).mesh(body.id);
  const corners = Array.from(indices).flatMap((i) => Array.from(positions.slice(i * 3, i * 3 + 3)));
  objects = [{ name: 'My <box>', color: '#ff0000', ...weld(corners) }];
});

describe.each(['stl', 'obj', '3mf', 'glb'] as ExportFormat[])('%s', (format) => {
  it('round-trips a watertight solid with the same size and orientation', () => {
    const [mesh] = importMeshes(`part.${format}`, exporters[format](objects));
    const { min, max } = boundsOf(mesh.positions);
    [10, 20, 30].forEach((s, i) => expect(max.getComponent(i) - min.getComponent(i)).toBeCloseTo(s, 3));
    const solid = meshToManifold(kernels.manifold, mesh);
    // Positive volume also proves the triangles still face outwards.
    expect(solid.volume()).toBeCloseTo(6000, 1);
    solid.delete();
  });
});

describe('import errors', () => {
  it('rejects unknown types and empty files', () => {
    expect(() => importMeshes('a.step', new Uint8Array())).toThrow(/Unsupported/);
    expect(() => importMeshes('a.stl', new Uint8Array())).toThrow(/No triangles/);
  });
});

describe('project files', () => {
  it('round-trips shapes and only the mesh data still in use', () => {
    const asset = { positions: new Float32Array([0, 0, 0]), indices: new Uint32Array([0, 0, 0]) };
    const body: Body = { ...createPrimitive('box'), kind: 'mesh', assetId: 'used' };
    const text = serialize('Demo', { features: [body], assets: { used: asset, unused: asset } });
    const { name, doc } = deserialize(text);
    expect(name).toBe('Demo');
    expect(doc.features).toEqual([body]);
    expect(Object.keys(doc.assets)).toEqual(['used']);
    expect(doc.assets.used.positions).toBeInstanceOf(Float32Array);
  });

  it('opens a project saved by Thinker CAD', () => {
    const node = (kind: string, extra: object) => ({ ...createPrimitive('box'), kind, ...extra });
    const round = node('cylinder', { sides: 64, bevel: 2, bevelSteps: 8 });
    const hexagon = node('cylinder', { sides: 6 });
    const group = node('group', { op: 'union', naturalSize: [1, 1, 1], children: [round, hexagon] });
    const { doc } = deserialize(
      JSON.stringify({ format: 'thinker-cad', version: 1, name: 'Old', nodes: [group], assets: {} }),
    );
    expect(doc.features).toMatchObject([
      { id: round.id, kind: 'cylinder' },
      { kind: 'edges', target: round.id, style: 'round', amount: 2, edges: 'all' },
      { id: hexagon.id, sides: 6 },
      { id: group.id, inputs: [round.id, hexagon.id] },
    ]);
    expect(doc.features[0]).not.toHaveProperty('sides');
  });

  it('rejects other JSON', () => {
    expect(() => deserialize('{"hello":1}')).toThrow(/Not a TinkerShape/);
  });
});
