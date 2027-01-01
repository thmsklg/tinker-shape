import { addVariable, changeVariables } from '../app/actions';
import { UNIT_OF, variableValue, withoutVariable, withVariable, withVariableName, withVariableText } from '../document/variables';
import type { VariableType } from '../document/types';
import { Dropdown, Field, IconButton } from '../kit/react/kit';
import { useDocument } from '../state/documentStore';

const TYPES: { value: VariableType; label: string }[] = [
  { value: 'length', label: 'Length' },
  { value: 'angle', label: 'Angle' },
  { value: 'number', label: 'Number' },
];

/** Numbers with a name, to be used in any size, distance or angle. The last row makes a new one. */
export function VariableTable() {
  const doc = useDocument((s) => s.doc);
  const variables = doc.variables ?? [];
  return (
    <>
      <h2>Variable table</h2>
      <div className="ui-table-wrap">
        <table className="ui-table ts-variables" data-testid="variables">
          <thead>
            <tr>
              <th>Name</th>
              <th>Type</th>
              <th>Value</th>
              <th>Description</th>
              <th aria-label="Delete" />
            </tr>
          </thead>
          <tbody>
            {variables.map(({ id, name, text, type = 'length', description = '' }) => {
              const value = variableValue(doc, name);
              const unit = UNIT_OF[type] ?? '';
              return (
                <tr key={id}>
                  <td>
                    <Field label={`Name of ${name}`} value={name} onCommit={(v) => changeVariables((d) => withVariableName(d, id, v))} />
                  </td>
                  <td>
                    <Dropdown label={`Type of ${name}`} options={TYPES} value={type} onChange={(v) => changeVariables((d) => withVariable(d, id, { type: v }))} />
                  </td>
                  <td>
                    <Field label={`Value of ${name}`} value={text} onCommit={(v) => v.trim() && changeVariables((d) => withVariableText(d, id, v))} />
                    <em>{typeof value === 'number' ? `= ${value}${unit}` : value}</em>
                  </td>
                  <td>
                    <Field label={`Description of ${name}`} value={description} onCommit={(v) => changeVariables((d) => withVariable(d, id, { description: v.trim() || undefined }))} />
                  </td>
                  <td>
                    <IconButton icon="close" label={`Delete ${name}`} onClick={() => changeVariables((d) => withoutVariable(d, id))} />
                  </td>
                </tr>
              );
            })}
            <tr>
              <td>
                <Field key={variables.length} label="New variable" value="" onCommit={(v) => v.trim() && addVariable(v)} />
              </td>
              <td colSpan={4} className="hint">Type a name to add a variable</td>
            </tr>
          </tbody>
        </table>
      </div>
      {!variables.length && (
        <p className="hint">Use a variable by its name wherever a number goes, such as width / 2. Change it here, and everything that uses it follows.</p>
      )}
    </>
  );
}
