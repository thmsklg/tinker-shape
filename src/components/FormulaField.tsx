import { setFormula } from '../app/actions';
import { clean } from '../document/transform';
import type { Feature } from '../document/types';
import { plainNumber } from '../document/variables';
import { Field, NumberField } from '../kit/react/kit';
import { useLook } from '../state/lookStore';

interface Props {
  label: string;
  value: number;
  min?: number;
  max?: number;
  onCommit(value: number): void;
  /** Whose number this is, and where it is in there, so that a formula can be put in its place. */
  feature: Feature;
  path: string;
}

/** A number, or a formula with variables that gives it. Basic only shows the number. */
export function FormulaField({ feature, path, ...props }: Props) {
  const isAdvanced = useLook((s) => s.advanced);
  const { label, value, min = -Infinity, max = Infinity, onCommit } = props;
  if (!isAdvanced) return <NumberField {...props} />;
  const formula = feature.formulas?.[path];
  const commit = (text: string) => {
    if (!text.trim()) return;
    const number = plainNumber(text);
    const limited = number === undefined ? undefined : Math.min(max, Math.max(min, number));
    if (limited === undefined || formula !== undefined) setFormula(feature.id, path, limited === undefined ? text : String(limited));
    else onCommit(limited);
  };
  return (
    <span className="ts-formula" title={formula === undefined ? undefined : `${formula} = ${clean(value)}`}>
      <Field label={label} value={formula ?? String(clean(value))} onCommit={commit} />
    </span>
  );
}
