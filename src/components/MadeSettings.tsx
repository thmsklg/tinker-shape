import { useId, type ComponentProps, type ReactNode } from 'react';
import { resultOf, setResult, targetsFor, updateMade, type Result } from '../app/making';
import { editSketch } from '../app/sketching';
import { findSketch, sketchesOf } from '../document/features';
import { SKETCH_AXES, type Doc, type Made } from '../document/types';
import { Dropdown, IconButton, Segmented } from '../kit/react/kit';
import { FormulaField } from './FormulaField';

const RESULTS: { value: Result; label: string; title: string }[] = [
  { value: 'new', label: 'New', title: 'A part of its own' },
  { value: 'add', label: 'Add', title: 'Joined to another part' },
  { value: 'remove', label: 'Remove', title: 'Cut out of another part' },
  { value: 'intersect', label: 'Overlap', title: 'Only what it shares with another part' },
];
const THINNEST = 0.01;
const FULL_TURN = 360;

/** A number with its name in front of it. */
export const NumberRow = (props: { text: string } & ComponentProps<typeof FormulaField>) => {
  const { text, ...field } = props;
  return (
    <label className="ts-row">
      {text}
      <span className="ts-number"><FormulaField {...field} /></span>
    </label>
  );
};

export function SwitchRow({ text, checked, onChange }: { text: string; checked: boolean; onChange(on: boolean): void }) {
  const id = useId();
  return (
    <div className="ts-row">
      <label htmlFor={id}>{text}</label>
      <input id={id} type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </div>
  );
}

export const Choice = ({ text, children }: { text: string; children: ReactNode }) => (
  <div className="ts-row">{text}{children}</div>
);

/** Sketches that come before a body in the list, so it can be made from them. */
const sketchesBefore = (doc: Doc, id: string) =>
  doc.features.slice(0, doc.features.findIndex((f) => f.id === id)).flatMap((f) => (f.kind === 'sketch' ? [f] : []));

function LoftSections({ doc, body }: { doc: Doc; body: Extract<Made, { kind: 'loft' }> }) {
  const used = sketchesOf(body);
  const free = sketchesBefore(doc, body.id).filter((s) => !used.includes(s.id));
  const use = ([sketch, ...then]: string[]) => updateMade(body.id, { sketch, then });
  return (
    <>
      <div className="ts-list" data-testid="loft-sketches">
        {used.map((id) => (
          <div key={id} className="ts-row ts-rule">
            <span>{findSketch(doc, id)?.name}</span>
            <IconButton icon="close" label="Leave this sketch out" disabled={used.length < 3} onClick={() => use(used.filter((u) => u !== id))} />
          </div>
        ))}
      </div>
      {free.length > 0 && (
        <Choice text="Then also">
          <Dropdown
            label="Another sketch"
            options={[{ value: '', label: 'None' }, ...free.map((s) => ({ value: s.id, label: s.name }))]}
            value=""
            onChange={(id) => id && use([...used, id])}
          />
        </Choice>
      )}
      <SwitchRow text="Straight sides" checked={!!body.straight} onChange={(straight) => updateMade(body.id, { straight })} />
    </>
  );
}

/** What only this way of making a body from a sketch has. */
function Specifics({ doc, body }: { doc: Doc; body: Made }) {
  const set = (patch: object) => updateMade(body.id, patch);
  const other = (reverse: boolean) => set({ reverse });
  if (body.kind === 'extrude') {
    return (
      <>
        <NumberRow text="Depth (mm)" label="Extrude depth" feature={body} path="depth" min={THINNEST} value={body.depth} onCommit={(depth) => set({ depth })} />
        <SwitchRow text="To the other side" checked={!!body.reverse} onChange={other} />
      </>
    );
  }
  if (body.kind === 'loft') return <LoftSections doc={doc} body={body} />;
  if (body.kind === 'sweep') {
    const sketches = sketchesBefore(doc, body.id).filter((s) => s.id !== body.sketch);
    return (
      <Choice text="Along">
        <Dropdown label="Sketch to follow" options={sketches.map((s) => ({ value: s.id, label: s.name }))} value={body.path} onChange={(path) => set({ path })} />
      </Choice>
    );
  }
  const lines = findSketch(doc, body.sketch)?.curves.filter((c) => c.kind === 'line') ?? [];
  const axes = [
    ...Object.entries(SKETCH_AXES).map(([value, label]) => ({ value, label: `${label} axis` })),
    ...lines.map((l, i) => ({ value: l.id, label: l.construction ? `Construction line ${i + 1}` : `Line ${i + 1}` })),
  ];
  return (
    <>
      <Choice text="Around">
        <Dropdown label="Turned around" options={axes} value={body.axis} onChange={(axis) => set({ axis })} />
      </Choice>
      <NumberRow text="Angle (°)" label="Revolve angle" feature={body} path="angle" min={THINNEST} max={FULL_TURN} value={body.angle} onCommit={(angle) => set({ angle })} />
      <SwitchRow text="The other way round" checked={!!body.reverse} onChange={other} />
    </>
  );
}

/** How a body is made from its sketches, and what that does to another part. */
export function MadeSettings({ doc, body }: { doc: Doc; body: Made }) {
  const { result, target } = resultOf(doc, body.id);
  const targets = targetsFor(doc, body.id);
  return (
    <div className="ts-sections" data-testid={`${body.kind}-settings`}>
      {result && targets.length > 0 && (
        <Segmented label="Result" options={RESULTS} value={result} onChange={(r) => void setResult(body.id, r)} />
      )}
      {target && (
        <Choice text="Part">
          <Dropdown
            label="Part to change"
            options={targets.map((b) => ({ value: b.id, label: b.name }))}
            value={target}
            onChange={(id) => void setResult(body.id, result!, id)}
          />
        </Choice>
      )}
      <Specifics doc={doc} body={body} />
      {sketchesOf(body).map((id, i, all) => (
        <button key={id} onClick={() => void editSketch(id)}>
          {all.length > 1 ? `Edit ${findSketch(doc, id)?.name ?? `sketch ${i + 1}`}` : 'Edit the sketch'}
        </button>
      ))}
    </div>
  );
}
