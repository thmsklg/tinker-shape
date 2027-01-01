import {
  allEdgesOf, deleteChange, roundAllEdges, roundPickedEdges, updateEdges,
} from '../app/actions';
import { maxEdgeAmount } from '../document/edges';
import { withDependencies } from '../document/features';
import type { Body, Doc, EdgeFeature, EdgeStyle } from '../document/types';
import { Icon, IconButton, Segmented, Slider } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { useLook } from '../state/lookStore';
import { NumberRow } from './MadeSettings';

const STYLES: { value: EdgeStyle; label: string }[] = [
  { value: 'round', label: 'Fillet' },
  { value: 'flat', label: 'Chamfer' },
];
const STEP = 0.1;
const roundedDown = (value: number) => Math.floor(value / STEP + 1e-6) * STEP;

const maxFor = (body: Body) => Math.max(roundedDown(maxEdgeAmount(body)), STEP);

const NotApplied = ({ id }: { id: string }) => {
  const problem = useEditor((s) => s.problems[id]);
  return problem ? <span className="ts-problem">Not applied: {problem}.</span> : null;
};

/** One edge feature: which edges, how large, and what is wrong with it. */
export function EdgeFeatureSettings({ feature, body }: { feature: EdgeFeature; body: Body }) {
  const count = feature.edges.length;
  const max = Math.max(maxFor(body), feature.amount);
  return (
    <div className="ts-sections" data-testid="edge-feature">
      <div className="ts-row">
        <Segmented label="Edge style" options={STYLES} value={feature.style} onChange={(style) => updateEdges(feature.id, { style })} />
        <IconButton icon="trash" label="Make these edges sharp again" onClick={() => deleteChange(feature.id)} />
      </div>
      <span className="hint">
        {feature.edges === 'all' ? 'All edges' : `${count} edge${count === 1 ? '' : 's'}`} of {body.name}
      </span>
      <div className="ts-slider">
        <span>{feature.style === 'round' ? 'Radius' : 'Width'}</span>
        <Slider label="Edge size" min={STEP} max={max} step={STEP} value={feature.amount} onChange={(amount) => updateEdges(feature.id, { amount })} />
      </div>
      <NumberRow text="Or exactly (mm)" label="Exact edge size" min={STEP} value={feature.amount} feature={feature} path="amount" onCommit={(amount) => updateEdges(feature.id, { amount })} />
      <NotApplied id={feature.id} />
    </div>
  );
}

/** Shown while edges are picked in the view. */
export function EdgePicking() {
  const doc = useDocument((s) => s.doc);
  const count = useEditor((s) => s.pickedEdges.length);
  // Only exact shapes know their edges.
  const isMesh = useEditor((s) =>
    s.selection.some((id) => withDependencies(doc, id).some((f) => f.kind === 'mesh')),
  );
  const hint = isMesh
    ? 'Imported models have no edges to pick.'
    : count
      ? `${count} edge${count === 1 ? '' : 's'} picked`
      : 'Click a shape, then its edges.';
  return (
    <div className="ts-sections" data-testid="edge-picking">
      <span>{hint}</span>
      <div className="ts-row">
        <button className="primary" disabled={!count} onClick={() => roundPickedEdges('round')}>
          <Icon name="roundEdge" />
          Round
        </button>
        <button disabled={!count} onClick={() => roundPickedEdges('flat')}>
          <Icon name="flatEdge" />
          Chamfer
        </button>
      </div>
    </div>
  );
}

/** One rounding for every edge of a body; 0 leaves them sharp. */
export function EdgeSettings({ doc, body }: { doc: Doc; body: Body }) {
  const isAdvanced = useLook((s) => s.advanced);
  const all = allEdgesOf(doc, body.id);
  const max = maxFor(body);
  return (
    <>
      <div className="ts-slider">
        <span>{isAdvanced ? 'All' : 'Round'}</span>
        <Slider label="All edges" min={0} max={max} step={STEP} value={Math.min(all?.amount ?? 0, max)} onChange={(v) => roundAllEdges(body.id, v)} />
      </div>
      {isAdvanced && all && (
        <div className="ts-row">
          <Segmented label="Style of all edges" options={STYLES} value={all.style} onChange={(style) => updateEdges(all.id, { style })} />
        </div>
      )}
      {all && <NotApplied id={all.id} />}
    </>
  );
}
