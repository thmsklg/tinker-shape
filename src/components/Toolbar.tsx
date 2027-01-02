import { useRef, type ReactNode } from 'react';
import * as actions from '../app/actions';
import { exportAs, openFile, saveProjectFile, type FileFormat } from '../app/files';
import { extrudeSketch, loftSketches, repeatSelection, revolveSketch, sweepSketch } from '../app/making';
import { startSketch } from '../app/sketching';
import { showWorkspaces } from '../app/routes';
import { withKeys, type ShortcutId } from '../app/shortcuts';
import { findBody, findFeature } from '../document/features';
import type { GroupOp } from '../document/types';
import { IMPORT_EXTENSIONS } from '../geometry/importers';
import { Icon, IconButton, MenuButton, Segmented, Title } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { useEditor, type Mode } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import { SketchTools, useOpenSketch } from './SketchSettings';
import { SHAPES_TOOL } from './ShapeLibrary';
import { showSettings } from './Settings';
import { ToolGroups, type Tool } from './ToolGroups';
import { UserMenu } from './UserMenu';

/** Left out in Basic where marked `advanced`. */
interface Choice {
  icon: string;
  label: string;
  advanced?: boolean;
}

/** Each also has a shortcut of the same name. */
const MODES: (Choice & { mode: Extract<Mode, ShortcutId> })[] = [
  { mode: 'mirror', icon: 'mirror', label: 'Mirror' },
  { mode: 'align', icon: 'align', label: 'Align' },
  { mode: 'edges', icon: 'roundEdge', label: 'Fillet', advanced: true },
  { mode: 'workplane', icon: 'plane', label: 'Workplane' },
  { mode: 'ruler', icon: 'ruler', label: 'Ruler' },
];

const COMBINE: (Choice & { op: GroupOp })[] = [
  { op: 'group', icon: 'group', label: withKeys('Group: join and cut out holes', 'group') },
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
  { value: 'advanced', label: 'Advanced', title: 'Also sketches, the feature list and more tools' },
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

const SAVE_STATES = {
  saved: { icon: 'check', label: 'Saved' },
  saving: { icon: 'refresh', label: 'Saving…' },
  error: { icon: 'warning', label: 'Not saved!' },
};

/** Whether the design is saved, beside its name. Only a failure needs words. */
function SaveState() {
  const state = useEditor((s) => s.saveState);
  const { icon, label } = SAVE_STATES[state];
  return (
    <span className={`ts-saved ${state}`} role="img" aria-label={label} title={label} data-testid="save-state">
      <Icon name={icon} />
      {state === 'error' && label}
    </span>
  );
}

/** Everything that changes the design, in both modes. */
function useTools(): Tool[][] {
  const doc = useDocument((s) => s.doc);
  const { selection, clipboard, tool, mode, openFeature, switchMode } = useEditor();
  const count = selection.length;
  const hasGroup = selection.some((id) => findBody(doc, id)?.kind === 'group');
  const isMoving = mode === 'select';
  const isTransforming = openFeature !== undefined && findFeature(doc, openFeature)?.kind === 'transform';
  const isAdvanced = useLook((s) => s.advanced);
  const isShown = (item: Choice) => isAdvanced || !item.advanced;
  const moving: Tool[] = isAdvanced
    ? [{ id: 'transform', icon: 'move', label: withKeys('Transform: move or turn a part', 'move'), on: isTransforming, run: () => actions.chooseTool('translate') }]
    : [
        { id: 'move', icon: 'move', label: withKeys('Move: show arrows', 'move'), on: isMoving && tool === 'translate', run: () => actions.chooseTool('translate') },
        { id: 'rotate', icon: 'rotR', label: withKeys('Rotate: show rings', 'rotate'), on: isMoving && tool === 'rotate', run: () => actions.chooseTool('rotate') },
      ];
  return [
    [
      { id: 'copy', icon: 'copy', label: withKeys('Copy', 'copy'), disabled: !count, run: actions.copy },
      { id: 'paste', icon: 'paste', label: withKeys('Paste', 'paste'), disabled: !clipboard.features.length, run: actions.paste },
      { id: 'duplicate', icon: 'duplicate', label: withKeys('Duplicate', 'duplicate'), disabled: !count, run: actions.duplicate },
      { id: 'delete', icon: 'trash', label: withKeys('Delete', 'remove'), disabled: !count, run: actions.deleteSelection },
    ],
    [
      ...COMBINE.filter(isShown).map(({ op, icon, label }) => ({ id: op, icon, label, disabled: count < 2, run: () => void actions.groupSelection(op) })),
      { id: 'ungroup', icon: 'ungroup', label: withKeys('Ungroup', 'ungroup'), disabled: !hasGroup, run: actions.ungroupSelection },
    ],
    [
      ...moving,
      ...MODES.filter(isShown).map(({ mode: m, icon, label }) => ({ id: m, icon, label: withKeys(label, m), on: mode === m, run: () => switchMode(m) })),
      { id: 'ground', icon: 'ground', label: withKeys('Place on ground', 'ground'), disabled: !count, run: () => void actions.placeOnGround() },
    ],
  ];
}

const BasicTools = () => <ToolGroups bar="basic" groups={useTools()} />;

const PATTERNS = [
  { label: 'Linear pattern', icon: 'patternLine', hint: 'In rows', run: () => void repeatSelection('line') },
  { label: 'Circular pattern', icon: 'patternCircle', hint: 'Around an axis', run: () => void repeatSelection('circle') },
  { label: 'Mirrored copy', icon: 'mirror', hint: 'On the other side', run: () => void repeatSelection('mirror') },
];

/** Advanced: also everything that adds a step to the design. */
function FeatureTools() {
  const { mode, switchMode } = useEditor();
  const tools = useTools();
  const groups: Tool[][] = [
    [
      { id: 'sketch', icon: 'sketch', label: withKeys('Sketch on a face or plane', 'sketch'), on: mode === 'plane', run: startSketch },
      { id: 'extrude', icon: 'extrude', label: withKeys('Extrude: give a sketch a depth', 'extrude'), run: extrudeSketch },
      { id: 'revolve', icon: 'revolve', label: withKeys('Revolve: turn a sketch around a line', 'revolve'), run: revolveSketch },
      { id: 'sweep', icon: 'sweep', label: 'Sweep: lead a sketch along another', run: sweepSketch },
      { id: 'loft', icon: 'loft', label: 'Loft: go from one sketch to the next', run: loftSketches },
    ],
    [
      { id: 'shell', icon: 'shell', label: 'Shell: hollow a part out', on: mode === 'shell', run: () => switchMode('shell') },
      { id: 'draft', icon: 'draft', label: 'Draft: tilt the sides of a part', on: mode === 'draft', run: () => switchMode('draft') },
      { id: 'pattern', icon: 'patternLine', label: 'Pattern: repeat a part', items: PATTERNS },
    ],
    ...tools,
    [SHAPES_TOOL],
  ];
  return <ToolGroups bar="advanced" groups={groups} />;
}

export function Toolbar() {
  const { name, rename, undo, redo, past, future } = useDocument();
  const isAdvanced = useLook((s) => s.advanced);
  const isSketching = useOpenSketch() !== undefined;

  return (
    <header className="ui-top ts-top">
      <IconButton icon="home" label="All designs" onClick={showWorkspaces} />
      <div className="ts-name">
        <Title label="Design name" value={name} onCommit={(v) => v.trim() && rename(v.trim())} />
        <SaveState />
      </div>
      <Group>
        <IconButton icon="undo" label={withKeys('Undo', 'undo')} disabled={!past.length} onClick={undo} />
        <IconButton icon="redo" label={withKeys('Redo', 'redo')} disabled={!future.length} onClick={redo} />
      </Group>
      {!isAdvanced && !isSketching && <BasicTools />}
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
        <IconButton icon="cog" label="Settings" onClick={() => void showSettings(true)} />
        <UserMenu />
      </Group>
      {isAdvanced && (
        <div className="ts-tool-row">{isSketching ? <SketchTools /> : <FeatureTools />}</div>
      )}
    </header>
  );
}
