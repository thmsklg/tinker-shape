import { Vector3 } from 'three';
import { newId } from '../document/factory';
import { recipeFor, visibleBodies } from '../document/features';
import { deserialize, serialize } from '../document/serializer';
import { bodyMatrix, boundsOf } from '../document/transform';
import type { Body, Doc, MeshAsset, Project, Vec3 } from '../document/types';
import { call, getMesh } from '../geometry/client';
import { exporters, type ExportFormat, type ExportObject } from '../geometry/exporters';
import { importMeshes } from '../geometry/importers';
import { recipeAssets } from '../geometry/recipeAssets';
import { weld } from '../geometry/weld';
import { newProject, useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { saveProject } from '../storage/projectDatabase';
import { docToSave } from '../storage/session';
import { guard, selectedBodies } from './actions';
import { commit } from './commit';
import { showWorkspace } from './routes';

/** Reading and writing files: project files, and models in other formats. */

export const PROJECT_EXTENSION = '.knubbel.json';
const IMPORT_COLOR = '#9aa4b2';
/** Bodies need some extent on every axis to be resizable (mm). */
const MIN_SIZE = 0.001;

export type FileFormat = ExportFormat | 'step';

const editor = () => useEditor.getState();

function download(filename: string, data: Uint8Array | string): void {
  const url = URL.createObjectURL(new Blob([data as BlobPart]));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileName = (extension: string, name = useDocument.getState().name) =>
  `${name.replace(/[^\p{L}\p{N}_-]+/gu, '_') || 'design'}${extension}`;

/** A body's triangles where it stands in the design. */
async function placedMesh(doc: Doc, body: Body): Promise<ExportObject> {
  const { positions, indices } = await getMesh(recipeFor(doc, body.id), doc.assets);
  const matrix = bodyMatrix(body);
  const point = new Vector3();
  const corners = new Float32Array(indices.length * 3);
  indices.forEach((index, i) => {
    point.fromArray(positions, index * 3).applyMatrix4(matrix).toArray(corners, i * 3);
  });
  return { name: body.name, color: body.color, ...weld(corners) };
}

/** Exports the selection, or everything if nothing is selected. Holes are never exported. */
export function exportAs(format: FileFormat) {
  return guard('Export', async () => {
    const { doc } = useDocument.getState();
    const selected = selectedBodies();
    const bodies = (selected.length ? selected : visibleBodies(doc)).filter((b) => !b.hole);
    if (!bodies.length) throw new Error('there are no solid shapes to export');
    if (format === 'step') {
      const named = bodies.map((b) => ({ recipe: recipeFor(doc, b.id), name: b.name, color: b.color }));
      const assets = recipeAssets(named.map((n) => n.recipe), doc.assets);
      download(fileName('.step'), await call('step', { bodies: named }, assets));
    } else {
      const objects = await Promise.all(bodies.map((b) => placedMesh(doc, b)));
      download(fileName(`.${format}`), exporters[format](objects));
    }
    editor().notify(`Exported ${bodies.length} object(s) as ${format.toUpperCase()}`);
  });
}

/** Downloads a workspace as a file that can be opened again here or elsewhere. */
const currentProject = () => ({ name: useDocument.getState().name, doc: docToSave() });

export function saveProjectFile({ name, doc }: Pick<Project, 'name' | 'doc'> = currentProject()) {
  download(fileName(PROJECT_EXTENSION, name), serialize(name, doc));
}

async function openProject(file: File): Promise<void> {
  const { name, doc } = deserialize(await file.text());
  const project = { ...newProject(name), doc };
  await saveProject(project);
  showWorkspace(project.id);
}

async function importModel(file: File): Promise<void> {
  const meshes = importMeshes(file.name, new Uint8Array(await file.arrayBuffer()));
  const assets: Record<string, MeshAsset> = {};
  const bodies: Body[] = [];
  let open = 0;
  for (const { name, positions, indices } of meshes) {
    const assetId = newId();
    const asset = { positions, indices };
    if (!(await call('isWatertight', { asset }))) open++;
    assets[assetId] = asset;
    const box = boundsOf(positions);
    bodies.push({
      id: newId(),
      kind: 'mesh',
      assetId,
      name,
      color: IMPORT_COLOR,
      hole: false,
      position: box.getCenter(new Vector3()).toArray(),
      rotation: [0, 0, 0],
      size: box.getSize(new Vector3()).toArray().map((s) => Math.max(s, MIN_SIZE)) as Vec3,
    });
  }
  await commit((d) => ({
    ...d,
    features: [...d.features, ...bodies],
    assets: { ...d.assets, ...assets },
  }));
  editor().select(bodies.map((b) => b.id));
  editor().notify(
    open
      ? `Imported ${bodies.length} object(s); ${open} not watertight, so they cannot be grouped`
      : `Imported ${bodies.length} object(s)`,
  );
}

export const openFile = (file: File) =>
  guard(`Opening ${file.name}`, () =>
    file.name.toLowerCase().endsWith('.json') ? openProject(file) : importModel(file),
  );
