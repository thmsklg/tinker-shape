import { deleteChange, updateTransform } from '../app/actions';
import type { Body, TransformFeature, Vec3 } from '../document/types';
import { IconButton, Section, Segmented } from '../kit/react/kit';
import { useEditor, type Tool } from '../state/editorStore';
import { FormulaField } from './FormulaField';

const AXES = ['X', 'Y', 'Z'] as const;
const HANDLES: { value: Tool; label: string; title: string }[] = [
  { value: 'translate', label: 'Arrows', title: 'Drag the arrows to move the part' },
  { value: 'rotate', label: 'Rings', title: 'Drag the rings to turn the part' },
];

function Amounts({ feature, field }: { feature: TransformFeature; field: 'move' | 'turn' }) {
  return (
    <div className="ts-fields">
      {AXES.map((axis, i) => (
        <label key={axis}>
          {axis}
          <FormulaField
            feature={feature}
            path={`${field}.${i}`}
            label={`${field === 'move' ? 'Move' : 'Turn'} ${axis}`}
            value={feature[field][i]}
            onCommit={(v) => updateTransform(feature.id, { [field]: feature[field].with(i, v) as Vec3 })}
          />
        </label>
      ))}
    </div>
  );
}

/** One transform: how far it moves and turns its part, in numbers or with the handles in the view. */
export function TransformSettings({ feature, body }: { feature: TransformFeature; body: Body }) {
  const { tool, set } = useEditor();
  return (
    <div className="ts-sections" data-testid="transform-feature">
      <div className="ts-row">
        <Segmented label="Handles" options={HANDLES} value={tool ?? 'translate'} onChange={(v) => set({ tool: v })} />
        <IconButton icon="trash" label="Delete this transform" onClick={() => deleteChange(feature.id)} />
      </div>
      <span className="hint">Moves {body.name} from where it was made, and turns it around its middle.</span>
      <Section title="Move (mm)"><Amounts feature={feature} field="move" /></Section>
      <Section title="Turn (°)"><Amounts feature={feature} field="turn" /></Section>
    </div>
  );
}
