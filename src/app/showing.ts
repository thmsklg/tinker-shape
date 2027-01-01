import { madeFrom, visibleBodies } from '../document/features';
import { useDocument } from '../state/documentStore';
import { GROUND, isShown, ORIGIN, PLANES, useEditor, type Workplane } from '../state/editorStore';
import { useLook, type Shading } from '../state/lookStore';

const editor = () => useEditor.getState();
const GEOMETRY = [ORIGIN, ...PLANES.map((p) => p.name)];

/** Shows or hides something in the view. The design itself, and what is saved or exported, stays the same. */
export function show(ids: string[], isOn: boolean): void {
  const { visibility, selection, select, set } = editor();
  set({ visibility: { ...visibility, ...Object.fromEntries(ids.map((id) => [id, isOn])) } });
  if (!isOn && selection.some((id) => ids.includes(id))) select(selection.filter((id) => !ids.includes(id)));
}

/** Whether this part is hidden. Basic has no list to bring one back with, so there every part is shown. */
export const isPartHidden = (id: string) => useLook.getState().advanced && !isShown(editor(), id);

export const switchPerspective = () => useLook.setState((s) => ({ perspective: !s.perspective }));
export const chooseShading = (shading: Shading) => useLook.setState({ shading });
/** X-ray, or back to the style that the app starts with. */
export const switchXray = () => chooseShading(useLook.getState().shading === 'xray' ? 'edges' : 'xray');

const doc = () => useDocument.getState().doc;
const partIds = () => visibleBodies(doc()).map((b) => b.id);

export const hideSelection = () => show(editor().selection, false);
export const showAllParts = () => show(partIds(), true);

export function isolateSelection(): void {
  const { selection } = editor();
  if (!selection.length) return;
  show(partIds().filter((id) => !selection.includes(id)), false);
  show(selection, true);
}

/** Hides every sketch. Once all are hidden, shows those again that are shown by themselves, or else all. */
export function toggleSketches(): void {
  const ids = doc().features.flatMap((f) => (f.kind === 'sketch' ? [f.id] : []));
  const isAnyOn = () => ids.some((id) => isShown(editor(), id, !madeFrom(doc(), id).length));
  if (isAnyOn()) return show(ids, false);
  const others = Object.entries(editor().visibility).filter(([id]) => !ids.includes(id));
  editor().set({ visibility: Object.fromEntries(others) });
  if (!isAnyOn()) show(ids, true);
}

export function togglePlanes(): void {
  const isAnyOn = GEOMETRY.some((name) => isShown(editor(), name));
  show(GEOMETRY, !isAnyOn);
}

/** Selects one of the planes every design has, or lets go of it. What is added or sketched next goes on it. */
export function choosePlane(plane: Workplane): void {
  const { workplane, select, set } = editor();
  select([]);
  set({ workplane: workplane === plane ? GROUND : plane });
}

const isDefaultPlane = (workplane: Workplane) => PLANES.some((p) => p.plane === workplane);

/**
 * Whether the grid is drawn. Advanced has its planes instead, except in a sketch and on a face, where
 * no plane is, or when the user wants both.
 */
export function hasGrid(): boolean {
  const { mode, workplane } = editor();
  const { advanced, grid } = useLook.getState();
  return !advanced || grid || mode === 'sketch' || !(workplane === GROUND || isDefaultPlane(workplane));
}

/** Lets go of everything, also of a plane. A workplane put on a face stays. */
export function deselect(): void {
  const { workplane, select, set } = editor();
  select([]);
  if (isDefaultPlane(workplane)) set({ workplane: GROUND });
}
