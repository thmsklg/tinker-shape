import { useMemo } from 'react';
import { extrudeSketch } from '../app/making';
import { constrain, deleteSketch, removePicked, toggleConstruction, tryOut } from '../app/sketching';
import { withKeys } from '../app/shortcuts';
import { findSketch } from '../document/features';
import { profileOf } from '../document/sketch';
import type { SketchFeature } from '../document/types';
import { Icon, IconButton, Section } from '../kit/react/kit';
import { dimensionText, isDimension, ruleName, type Constraint } from '../sketch/rules';
import { useDocument } from '../state/documentStore';
import { useEditor } from '../state/editorStore';
import { useSketch, type SketchTool } from '../state/sketchStore';
import { ToolGroups, type Tool } from './ToolGroups';

/** The sketch that is being drawn, if any. */
export function useOpenSketch(): SketchFeature | undefined {
  const doc = useDocument((s) => s.doc);
  const id = useEditor((s) => (s.mode === 'sketch' ? s.openFeature : undefined));
  return id ? findSketch(doc, id) : undefined;
}

type Pen = { tool: Exclude<SketchTool, 'pick'>; icon: string; label: string };

const DRAWING: Pen[] = [
  { tool: 'line', icon: 'line', label: 'Line' },
  { tool: 'corner', icon: 'rectangle', label: 'Rectangle' },
  { tool: 'centre', icon: 'rectangleCentre', label: 'Centre rectangle' },
  { tool: 'circle', icon: 'circle', label: 'Circle' },
  { tool: 'arc', icon: 'arc', label: 'Arc' },
  { tool: 'edge', icon: 'useEdge', label: 'Use an edge of a part' },
];
const EDITING: Pen[] = [
  { tool: 'trim', icon: 'trim', label: 'Trim: take a piece away' },
  { tool: 'extend', icon: 'extend', label: 'Extend to the next curve' },
  { tool: 'offset', icon: 'offset', label: 'Offset: draw it once more at a distance' },
  { tool: 'round', icon: 'roundCorner', label: 'Round a corner' },
];

const CONSTRAINTS: { kind: Constraint; label: string }[] = [
  { kind: 'coincident', label: 'Coincident' },
  { kind: 'horizontal', label: 'Horizontal' },
  { kind: 'vertical', label: 'Vertical' },
  { kind: 'parallel', label: 'Parallel' },
  { kind: 'perpendicular', label: 'Perpendicular' },
  { kind: 'equal', label: 'Equal' },
  { kind: 'tangent', label: 'Tangent' },
];

/** What can be drawn. Takes the place of the modelling tools while a sketch is open. */
export function SketchTools() {
  const { tool, picked, use } = useSketch();
  const pen = ({ tool: t, icon, label }: Pen): Tool => (
    { id: t, icon, label: withKeys(label, t), on: tool === t, run: () => use(tool === t ? 'pick' : t) }
  );
  const groups: Tool[][] = [
    [
      ...DRAWING.map(pen),
      { id: 'construction', icon: 'construction', label: withKeys('Construction line, or back', 'construction'), run: toggleConstruction },
    ],
    EDITING.map(pen),
    [
      pen({ tool: 'dimension', icon: 'dimension', label: 'Dimension' }),
      ...CONSTRAINTS.map(({ kind, label }) => ({ id: kind, icon: kind, label: withKeys(label, kind), run: () => void constrain(kind) })),
    ],
    [{ id: 'delete', icon: 'trash', label: withKeys('Delete', 'removePicked'), disabled: !picked.length, run: () => removePicked() }],
  ];
  return <ToolGroups bar="sketch" groups={groups} />;
}

const settled = (freedom: number | undefined) => {
  if (freedom === undefined) return 'Some constraints contradict each other.';
  if (!freedom) return 'Every size and place is settled.';
  return `${freedom} ${freedom === 1 ? 'size or place is' : 'sizes or places are'} still open.`;
};

/** How far the open sketch is settled, and the rules in it. */
export function SketchSettings({ sketch }: { sketch: SketchFeature }) {
  const freedom = useMemo(() => tryOut(sketch)?.freedom, [sketch]);
  const { problem } = profileOf(sketch);
  return (
    <div className="ts-sections" data-testid="sketch-settings">
      <span className="hint">
        {sketch.curves.length ? settled(freedom) : 'Choose a tool above and click in the view to draw.'}
      </span>
      {sketch.curves.length > 0 && problem && <span className="hint">{`Cannot be extruded yet: ${problem}.`}</span>}
      <div className="ts-row">
        <button className="primary" disabled={!!problem} title={withKeys('Extrude', 'extrude')} onClick={extrudeSketch}>
          Extrude
        </button>
        <IconButton icon="trash" label="Delete this sketch" onClick={() => deleteSketch(sketch.id)} />
      </div>
      {sketch.rules.length > 0 && (
        <Section title={`Constraints (${sketch.rules.length})`}>
          <div className="ts-list" data-testid="rules">
            {sketch.rules.map((rule) => (
              <div key={rule.id} className="ts-row ts-rule">
                <span>{ruleName(rule)}</span>
                {isDimension(rule) && <em>{dimensionText(rule)}</em>}
                <button className="icon" aria-label={`Delete ${ruleName(rule)}`} title="Delete" onClick={() => removePicked([rule.id])}>
                  <Icon name="close" />
                </button>
              </div>
            ))}
          </div>
        </Section>
      )}
    </div>
  );
}
