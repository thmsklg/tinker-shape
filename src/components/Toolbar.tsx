import { useRef, type ReactNode } from 'react';
import * as actions from '../app/actions';
import { exportAs, openFile, saveProjectFile, type FileFormat } from '../app/files';
import { showWorkspaces } from '../app/routes';
import { findBody } from '../document/features';
import type { GroupOp } from '../document/types';
import { IMPORT_EXTENSIONS } from '../geometry/importers';
import { Field, Icon, IconButton, MenuButton, Segmented } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { useEditor, type Mode } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import { ShapeTools } from './ShapeLibrary';
import { showSettings } from './Settings';

/** Tools marked `advanced` are left out in Basic. */
interface Tool {
  icon: string;
  label: string;
  advanced?: boolean;
}

const MODES: (Tool & { mode: Mode })[] = [
  { mode: 'mirror', icon: 'mirror', label: 'Mirror (F)' },
  { mode: 'align', icon: 'align', label: 'Align (L)' },
  { mode: 'edges', icon: 'roundEdge', label: 'Round edges (E)', advanced: true },
  { mode: 'workplane', icon: 'plane', label: 'Workplane (W)' },
  { mode: 'ruler', icon: 'ruler', label: 'Ruler (M)' },
];

const COMBINE: (Tool & { op: GroupOp })[] = [
  { op: 'group', icon: 'group', label: 'Group: join and cut out holes (Ctrl+G)' },
  { op: 'subtract', icon: 'subtract', label: 'Subtract from the first shape', advanced: true },
  { op: 'intersect', icon: 'intersect', label: 'Keep only the overlap', advanced: true },
];

const FORMATS: { format: FileFormat; label: string; hint: string }[] = [
  { format: 'stl', label: 'STL', hint: '3D printing' },
  { format: '3mf', label: '3MF', hint: '3D printing, with colours' },
  { format: 'step', label: 'STEP', hint: 'Exact, for other CAD apps' },
  { format: 'obj', label: 'OBJ', hint: '3D graphics' },
  { format: 'glb', label: 'GLB', hint: 'Websites and viewers' },
];

const LEVELS = [
  { value: 'basic', label: 'Basic', title: 'Shapes, holes and groups' },
  { value: 'advanced', label: 'Advanced', title: 'Also the feature list, single edges and more tools' },
];

const Group = ({ children }: { children: ReactNode }) => <div className="ts-tools">{children}</div>;

/** The hidden file field behind an Open button. */
export function OpenButton({ label, accept }: { label: string; accept: string[] }) {
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      <IconButton icon="upload" label={label} onClick={() => file.current?.click()} />
      <input
        ref={file}
        hidden
        data-testid="file-input"
        type="file"
        accept={accept.join(',')}
        onChange={(e) => {
          const chosen = e.target.files?.[0];
          e.target.value = '';
          if (chosen) void openFile(chosen);
        }}
      />
    </>
  );
}

export const HomeButton = () => (
  <button className="ts-home" title="All designs" onClick={showWorkspaces}>
    <img src="./icon.svg" alt="" />
    TinkerShape
  </button>
);

/** Everything that changes the design. Basic has it beside the name, Advanced in a row of its own. */
function Tools() {
  const doc = useDocument((s) => s.doc);
  const { selection, clipboard, tool, mode, set, switchMode } = useEditor();
  const count = selection.length;
  const hasGroup = selection.some((id) => findBody(doc, id)?.kind === 'group');
  const isMoving = mode === 'select';
  const isAdvanced = useLook((s) => s.advanced);
  const isShown = (item: Tool) => isAdvanced || !item.advanced;

  return (
    <>
      <Group>
        <IconButton icon="copy" label="Copy (Ctrl+C)" disabled={!count} onClick={actions.copy} />
        <IconButton icon="paste" label="Paste (Ctrl+V)" disabled={!clipboard.features.length} onClick={actions.paste} />
        <IconButton icon="duplicate" label="Duplicate (Ctrl+D)" disabled={!count} onClick={actions.duplicate} />
        <IconButton icon="trash" label="Delete (Del)" disabled={!count} onClick={actions.deleteSelection} />
      </Group>
      <Group>
        {COMBINE.filter(isShown).map(({ op, icon, label }) => (
          <IconButton key={op} icon={icon} label={label} disabled={count < 2} onClick={() => void actions.groupSelection(op)} />
        ))}
        <IconButton icon="ungroup" label="Ungroup (Ctrl+Shift+G)" disabled={!hasGroup} onClick={actions.ungroupSelection} />
      </Group>
      <Group>
        <IconButton icon="move" label="Move (T)" on={isMoving && tool === 'translate'} onClick={() => set({ tool: 'translate', mode: 'select' })} />
        <IconButton icon="rotR" label="Rotate (R)" on={isMoving && tool === 'rotate'} onClick={() => set({ tool: 'rotate', mode: 'select' })} />
        {MODES.filter(isShown).map(({ mode: m, icon, label }) => (
          <IconButton key={m} icon={icon} label={label} on={mode === m} onClick={() => switchMode(m)} />
        ))}
        <IconButton icon="ground" label="Place on ground (D)" disabled={!count} onClick={() => void actions.placeOnGround()} />
      </Group>
    </>
  );
}

export function Toolbar() {
  const { name, rename, undo, redo, past, future } = useDocument();
  const isAdvanced = useLook((s) => s.advanced);

  return (
    <header className="ui-top ts-top">
      <HomeButton />
      <div className="ts-name">
        <Field label="Design name" value={name} onCommit={(v) => v.trim() && rename(v.trim())} />
      </div>
      <Group>
        <IconButton icon="undo" label="Undo (Ctrl+Z)" disabled={!past.length} onClick={undo} />
        <IconButton icon="redo" label="Redo (Ctrl+Y)" disabled={!future.length} onClick={redo} />
      </Group>
      {!isAdvanced && <Tools />}
      <span className="ts-spring" />
      <Segmented
        label="How much to show"
        options={LEVELS}
        value={isAdvanced ? 'advanced' : 'basic'}
        onChange={(level) => actions.setAdvanced(level === 'advanced')}
      />
      <Group>
        <OpenButton label="Import a model or open a design" accept={[...IMPORT_EXTENSIONS, '.json']} />
        <IconButton icon="save" label="Save a copy as a file" onClick={() => saveProjectFile()} />
        <MenuButton
          label="Export"
          items={FORMATS.map(({ format, label, hint }) => ({ label, hint, run: () => void exportAs(format) }))}
        >
          <Icon name="download" />
          Export
        </MenuButton>
        <IconButton icon="cog" label="Settings" onClick={() => void showSettings()} />
      </Group>
      {isAdvanced && (
        <div className="ts-tool-row">
          <Group>
            <ShapeTools />
          </Group>
          <Tools />
        </div>
      )}
    </header>
  );
}
