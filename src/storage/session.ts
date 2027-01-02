import { pruneAssets } from '../document/serializer';
import type { Doc, Project } from '../document/types';
import { useDocument, wholeDoc } from '../state/documentStore';
import { EMPTY_CLIPBOARD, GROUND, useEditor } from '../state/editorStore';
import { getProject, saveProject, usesServer } from './projectDatabase';

const AUTOSAVE_MS = 500;
let timer: ReturnType<typeof setTimeout> | undefined;
/** The latest save; each one waits for the one before, so an older state never lands last. */
let saving = Promise.resolve();

/**
 * The design as it is saved. What is being drawn for the Sketch extrusion shape is left out until it is
 * one: after a reload, Basic could neither go on with it nor show that it is there.
 */
export function docToSave(): Doc {
  const doc = wholeDoc(useDocument.getState());
  const { shapeSketch } = useEditor.getState();
  return shapeSketch ? { ...doc, features: doc.features.filter((f) => f.id !== shapeSketch) } : doc;
}

function save(): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  const { projectId, name } = useDocument.getState();
  const project = { id: projectId, name, doc: pruneAssets(docToSave()), updatedAt: Date.now() };
  saving = saving.then(() => write(project));
  return saving;
}

async function write(project: Project): Promise<void> {
  try {
    await saveProject(project);
    if (!timer) useEditor.getState().set({ saveState: 'saved' });
  } catch (error) {
    useEditor.getState().set({ saveState: 'error' });
    useEditor.getState().notify(`Could not save: ${(error as Error).message}`);
  }
}

/** Writes any pending change immediately. */
export const flush = () => (timer ? save() : saving);

/** Loads a saved workspace into the editor. Resolves to false if it does not exist. */
export async function loadProject(id: string): Promise<boolean> {
  await flush();
  const project = await getProject(id);
  if (!project) return false;
  const editor = useEditor.getState();
  editor.set({
    selection: [],
    pickedEdges: [],
    pickedFaces: [],
    problems: {},
    workplane: GROUND,
    visibility: {},
    mode: 'select',
    message: '',
    saveState: 'saved',
    // Imported mesh data belongs to its workspace, so those copies cannot be pasted elsewhere.
    clipboard: editor.clipboard.features.some((f) => f.kind === 'mesh')
      ? EMPTY_CLIPBOARD
      : editor.clipboard,
  });
  useDocument.getState().load(project);
  return true;
}

/** Saves every later change to the loaded workspace. */
export function startAutosave(): void {
  const saveSoon = () => {
    clearTimeout(timer);
    useEditor.getState().set({ saveState: 'saving' });
    timer = setTimeout(save, AUTOSAVE_MS);
  };
  useDocument.subscribe((state, previous) => {
    // Opening a workspace is not an edit and must not change its "last edited" time.
    if (state.loads !== previous.loads) return;
    if (state.doc === previous.doc && state.name === previous.name) return;
    saveSoon();
  });
  // A drawing that was left out so far, and stays in the design as a sketch.
  useEditor.subscribe(({ shapeSketch }, { shapeSketch: drawn }) => {
    if (drawn && !shapeSketch && useDocument.getState().doc.features.some((f) => f.id === drawn)) saveSoon();
  });
  window.addEventListener('pagehide', () => void flush());
  // A server may not receive a large save once the page is gone, so ask before leaving.
  window.addEventListener('beforeunload', (event) => {
    if (!usesServer() || useEditor.getState().saveState === 'saved') return;
    event.preventDefault();
    void flush();
  });
}
