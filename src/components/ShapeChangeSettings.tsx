import { changeWithFaces, deleteChange, patchFeature } from '../app/actions';
import { updateMade } from '../app/making';
import { visibleBodies } from '../document/features';
import type { Axis, Body, Doc, DraftFeature, Group, Repeat, ShellFeature } from '../document/types';
import { Dropdown, IconButton, Segmented } from '../kit/react/kit';
import { useEditor } from '../state/editorStore';
import { Choice, NumberRow, SwitchRow } from './MadeSettings';

const AXES: { value: Axis; label: string }[] = [
  { value: 0, label: 'X' },
  { value: 1, label: 'Y' },
  { value: 2, label: 'Z' },
];
const THINNEST = 0.01;
/** Steeper than this, sides would all but lie down (degrees). */
const STEEPEST = 80;
const MOST_COPIES = 200;
const FULL_TURN = 360;

const plural = (count: number, what: string) => `${count} ${what}${count === 1 ? '' : 's'}`;

/** Shown while faces are picked in the view. */
export function FacePicking({ kind }: { kind: 'shell' | 'draft' }) {
  const { selection, pickedFaces } = useEditor();
  const count = pickedFaces.length;
  const hints =
    kind === 'shell'
      ? ['Click a shape, then the faces to leave open.', `Open at ${plural(count, 'face')}.`]
      : ['Click the flat face that keeps its size.', 'Now click the faces to tilt.', `${plural(count - 1, 'face')} to tilt.`];
  const step = kind === 'shell' ? Math.min(count, 1) : Math.min(count, 2);
  return (
    <div className="ts-sections" data-testid="face-picking">
      <span>{selection.length ? hints[step] : 'Click a shape first.'}</span>
      <button className="primary" disabled={step < (kind === 'shell' ? 1 : 2)} onClick={() => changeWithFaces(kind)}>
        {kind === 'shell' ? 'Hollow out' : 'Tilt'}
      </button>
    </div>
  );
}

export function FaceFeatureSettings({ feature, body }: { feature: ShellFeature | DraftFeature; body: Body }) {
  const problem = useEditor((s) => s.problems[feature.id]);
  return (
    <div className="ts-sections" data-testid={`${feature.kind}-feature`}>
      <div className="ts-row">
        <span className="hint">{plural(feature.faces.length, 'face')} of {body.name}</span>
        <IconButton icon="trash" label={`Delete this ${feature.kind}`} onClick={() => deleteChange(feature.id)} />
      </div>
      {feature.kind === 'shell' ? (
        <NumberRow text="Walls (mm)" label="Wall thickness" feature={feature} path="thickness" min={THINNEST} value={feature.thickness} onCommit={(thickness) => patchFeature(feature.id, { thickness })} />
      ) : (
        <NumberRow text="Angle (°)" label="Draft angle" feature={feature} path="angle" min={-STEEPEST} max={STEEPEST} value={feature.angle} onCommit={(angle) => patchFeature(feature.id, { angle })} />
      )}
      {problem && <span className="ts-problem">Not applied: {problem}.</span>}
    </div>
  );
}

/** How a pattern repeats its part. */
export function PatternSettings({ doc, body }: { doc: Doc; body: Group }) {
  const repeat = body.repeat!;
  const set = (next: Repeat) => updateMade(body.id, { repeat: next });
  const axisOf = (label: string, axis: Axis, onChange: (axis: Axis) => void) => (
    <Segmented label={label} options={AXES} value={axis} onChange={onChange} />
  );
  const count = (label: string, path: string, value: number, onCommit: (v: number) => void) => (
    <NumberRow text="How many" label={label} feature={body} path={path} min={1} max={MOST_COPIES} value={value} onCommit={(v) => onCommit(Math.round(v))} />
  );
  if (repeat.kind === 'line') {
    const [first, second] = repeat.rows;
    const row = (i: number, patch: object) => set({ ...repeat, rows: repeat.rows.map((r, n) => (n === i ? { ...r, ...patch } : r)) });
    return (
      <div className="ts-sections" data-testid="pattern-settings">
        {repeat.rows.map((r, i) => {
          const which = i ? 'Second' : 'First';
          return (
            <div key={i} className="ts-sections">
              {axisOf(`${which} direction`, r.axis, (axis) => row(i, { axis }))}
              <NumberRow text="Apart (mm)" label={`${which} distance`} feature={body} path={`repeat.rows.${i}.distance`} value={r.distance} onCommit={(distance) => row(i, { distance })} />
              {count(`${which} count`, `repeat.rows.${i}.count`, r.count, (v) => row(i, { count: v }))}
            </div>
          );
        })}
        <SwitchRow
          text="Also in a second direction"
          checked={!!second}
          onChange={(on) => set({ ...repeat, rows: on ? [first, { ...first, axis: first.axis === 1 ? 0 : 1, count: 2 }] : [first] })}
        />
      </div>
    );
  }
  if (repeat.kind === 'mirror') {
    return (
      <div className="ts-sections" data-testid="pattern-settings">
        {axisOf('Mirrored along', repeat.axis, (axis) => set({ ...repeat, axis }))}
        <NumberRow text="Mirror at (mm)" label="Mirror at" feature={body} path="repeat.at" value={repeat.at} onCommit={(at) => set({ ...repeat, at })} />
      </div>
    );
  }
  const earlier = doc.features.slice(0, doc.features.findIndex((f) => f.id === body.id));
  const shown = new Set(visibleBodies({ ...doc, features: earlier }).map((b) => b.id));
  const around = earlier.flatMap((f) => (shown.has(f.id) && !body.inputs.includes(f.id) && 'name' in f ? [{ value: f.id, label: f.name }] : []));
  return (
    <div className="ts-sections" data-testid="pattern-settings">
      {axisOf('Around', repeat.axis, (axis) => set({ ...repeat, axis }))}
      <Choice text="Through">
        <Dropdown
          label="Middle of the circle"
          options={[{ value: '', label: 'The origin' }, ...around]}
          value={repeat.around ?? ''}
          onChange={(id) => set({ ...repeat, around: id || undefined })}
        />
      </Choice>
      <NumberRow text="Angle (°)" label="Pattern angle" feature={body} path="repeat.angle" min={-FULL_TURN} max={FULL_TURN} value={repeat.angle} onCommit={(angle) => set({ ...repeat, angle })} />
      {count('Pattern count', 'repeat.count', repeat.count, (v) => set({ ...repeat, count: v }))}
    </div>
  );
}
