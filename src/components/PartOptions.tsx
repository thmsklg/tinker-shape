import { standWithSize, updateBody } from '../app/actions';
import { gearModule, gearSize, pitchRadius, type GearBody } from '../document/gears';
import { METRIC, nutSize, type ThreadedBody } from '../document/threads';
import type { Body } from '../document/types';
import { Dropdown, Slider } from '../kit/react/kit';
import { useEditor } from '../state/editorStore';

/** Settings of ready-made machine parts: threads, nuts and gears. */

const CUSTOM = 'custom';
const OUTLINES = [
  { value: 'hexagon' as const, label: 'Hexagon' },
  { value: 'round' as const, label: 'Round' },
];

export function SliderRow({ label, ...slider }: React.ComponentProps<typeof Slider>) {
  return (
    <div className="ts-slider">
      <span>{label}</span>
      <Slider label={label} {...slider} />
    </div>
  );
}

function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange(value: boolean): void }) {
  return (
    <label className="ts-row">
      {label}
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Changes from one drag of a slider merge into a single undo step. */
const setter = (body: Body) => (patch: Partial<Body>) =>
  void updateBody(body.id, patch, `${body.id}-${Object.keys(patch).join()}`);

export function ThreadOptions({ body }: { body: ThreadedBody }) {
  const problem = useEditor((s) => s.problems[body.id]);
  const set = setter(body);
  const isNut = body.kind === 'nut';
  const diameter = isNut ? body.diameter : body.size[0];
  const metric = METRIC.find((m) => m.diameter === diameter && m.pitch === body.pitch);

  const choose = (name: string) => {
    const chosen = METRIC.find((m) => m.name === name);
    if (!chosen) return;
    const { pitch, flats, nut } = chosen;
    if (isNut) standWithSize(body.id, nutSize(body.outline, flats, nut), { pitch, diameter: chosen.diameter });
    else set({ size: [chosen.diameter, chosen.diameter, body.size[2]], pitch });
  };
  const sizes = METRIC.map((m) => ({ value: m.name, label: `${m.name} × ${m.pitch}` }));

  return (
    <>
      <div className="ts-row">
        <span>Thread</span>
        <Dropdown label="Thread size" value={metric?.name ?? CUSTOM} options={metric ? sizes : [{ value: CUSTOM, label: 'Custom' }, ...sizes]} onChange={choose} />
      </div>
      {isNut && (
        <>
          <div className="ts-row">
            <span>Outside</span>
            <Dropdown label="Outside" value={body.outline} options={OUTLINES} onChange={(outline) => set({ outline, size: nutSize(outline, body.size[1], body.size[2]) })} />
          </div>
          <SliderRow label="Diameter" min={2} max={Math.max(50, diameter)} step={0.5} value={diameter} onChange={(v) => set({ diameter: v })} />
        </>
      )}
      <SliderRow label="Pitch" min={0.35} max={Math.max(6, body.pitch)} step={0.05} value={body.pitch} onChange={(pitch) => set({ pitch })} />
      {(isNut || body.hole) && (
        <SliderRow label="Gap" min={0} max={0.6} step={0.05} value={body.clearance} onChange={(clearance) => set({ clearance })} />
      )}
      <SwitchRow label="Left-handed" checked={!!body.leftHand} onChange={(leftHand) => set({ leftHand })} />
      {(isNut || !body.hole) && (
        <SwitchRow label={isNut ? 'Wider at the ends' : 'Narrower at the ends'} checked={body.chamfer} onChange={(chamfer) => set({ chamfer })} />
      )}
      {problem && <span className="ts-problem">Not threaded: {problem}.</span>}
      {!isNut && (
        <p className="hint">
          {body.hole
            ? 'Group it with a shape to cut a hole that a rod of this size turns in. The gap is added around it.'
            : 'Make it a hole and group it with a shape to cut a thread into that.'}
        </p>
      )}
    </>
  );
}

export function GearOptions({ body }: { body: GearBody }) {
  const set = setter(body);
  const module = gearModule(body);
  const meeting = 2 * pitchRadius({ teeth: body.teeth, module });
  return (
    <>
      <SliderRow label="Teeth" min={6} max={120} value={body.teeth} onChange={(teeth) => set({ teeth, size: gearSize(module, teeth, body.size[2]) })} />
      <SliderRow label="Module" min={0.5} max={Math.max(5, module)} step={0.25} value={module} onChange={(m) => set({ size: gearSize(m, body.teeth, body.size[2]) })} />
      <SliderRow label="Bore" min={0} max={Math.max(1, Math.floor(meeting - 3.5 * module))} step={0.5} value={body.bore} onChange={(bore) => set({ bore })} />
      <SliderRow label="Pressure" min={14.5} max={25} step={0.5} value={body.pressureAngle} onChange={(pressureAngle) => set({ pressureAngle })} />
      <SliderRow label="Slant" min={-45} max={45} value={body.helix} onChange={(helix) => set({ helix })} />
      <SliderRow label="Backlash" min={0} max={0.6} step={0.05} value={body.backlash} onChange={(backlash) => set({ backlash })} />
      <p className="hint">
        Meets other gears {+(meeting / 2).toFixed(2)} mm from its middle. Pressure and slant are angles in degrees. They fit if module and pressure are the same
        {body.helix !== 0 && ', and the slant is opposite'}.
      </p>
    </>
  );
}
