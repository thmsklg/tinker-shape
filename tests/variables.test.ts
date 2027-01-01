import { beforeEach, describe, expect, it } from 'vitest';
import { createExtrusion, createSketch } from '../src/document/factory';
import { findBody } from '../src/document/features';
import { canStandAt, mapBodies, withGroup } from '../src/document/operations';
import { deserialize, serialize } from '../src/document/serializer';
import type { Doc, Feature, SketchFeature } from '../src/document/types';
import {
  calculated, variableValue, withCalculations, withFormula, withNewVariable, withoutVariable, withVariableName, withVariableText,
} from '../src/document/variables';
import { useDocument, wholeDoc } from '../src/state/documentStore';
import { box } from './design';

const names = { wall: 2, width: 40 } as Record<string, number>;
const value = (text: string) =>
  calculated(text, (name) => {
    if (!(name in names)) throw new Error(`there is no variable called ${name}`);
    return names[name];
  });

describe('formulas', () => {
  it('calculate as people write them', () => {
    expect(value('width / 2 - 2 * wall')).toBe(16);
    expect(value('-(1 + 2) * 3')).toBe(-9);
    expect(value('2 ^ 3 ^ 0 + 1')).toBe(3);
    expect(value('10 − 4 × 2')).toBe(2);
    expect(value('#width + 1,5 mm')).toBe(41.5);
    expect(value('8 / 4 / 2')).toBe(1);
  });

  it('say what is wrong', () => {
    expect(() => value('2 +')).toThrow('not a complete formula');
    expect(() => value('(2')).toThrow('not a complete formula');
    expect(() => value('2 3')).toThrow('not a complete formula');
    expect(() => value('1 / 0')).toThrow('no result');
    expect(() => value('height')).toThrow('no variable called height');
    expect(() => value('2 & 3')).toThrow('cannot be read');
  });
});

describe('variables', () => {
  const plate = box([40, 20, 5], [0, 0, 0]);
  /** What the app does after every step. */
  const after = (doc: Doc, before?: Doc) => withCalculations(doc, before).doc;
  const start = (): Doc => {
    const named = withNewVariable({ features: [plate], assets: {} });
    const [{ id }] = named.variables!;
    return withVariableText(withVariableName(named, id, 'w'), id, '30');
  };
  const sizeOf = (doc: Doc) => findBody(doc, plate.id)!.size;

  it('change everything that uses them', () => {
    let doc = after(withFormula(start(), plate.id, 'size.0', 'w * 2'));
    expect(sizeOf(doc)).toEqual([60, 20, 5]);
    doc = after(withVariableText(doc, doc.variables![0].id, '12'), doc);
    expect(sizeOf(doc)).toEqual([24, 20, 5]);
    const copy = deserialize(serialize('Plate', doc)).doc;
    expect(sizeOf(after(withVariableText(copy, doc.variables![0].id, '5')))).toEqual([10, 20, 5]);
  });

  it('give way to what is set by hand', () => {
    const doc = after(withFormula(start(), plate.id, 'size.0', 'w'));
    const pulled = after(mapBodies([plate.id], (b) => ({ ...b, size: [33, 20, 5] }))(doc), doc);
    expect(sizeOf(pulled)[0]).toBe(33);
    expect(pulled.features[0].formulas).toBeUndefined();
    const moved = after(mapBodies([plate.id], (b) => ({ ...b, position: [1, 2, 3] }))(doc), doc);
    expect(moved.features[0].formulas).toEqual({ 'size.0': 'w' });
    // The same number typed in its place counts as well.
    expect(after(withFormula(doc, plate.id, 'size.0', '30'), doc).features[0].formulas).toBeUndefined();
  });

  it('use each other, but never themselves', () => {
    let doc = withNewVariable(start());
    const [w, second] = doc.variables!;
    doc = withVariableText(doc, second.id, 'w / 3');
    expect(variableValue(doc, second.name)).toBe(10);
    doc = withVariableName(doc, w.id, 'breite');
    expect(doc.variables![1].text).toBe('breite / 3');
    expect(() => withoutVariable(doc, w.id)).toThrow(`${second.name} uses it`);
    expect(() => after(withVariableText(doc, w.id, `${second.name} + 1`))).toThrow('depend on itself');
    expect(() => withVariableName(doc, w.id, second.name)).toThrow('already');
    expect(() => withVariableName(doc, w.id, '2x')).toThrow('starts with a letter');
  });

  it('refuse sizes that cannot be', () => {
    expect(() => after(withFormula(start(), plate.id, 'size.0', 'w - 30'))).toThrow('more than 0');
    expect(() => after(withFormula(start(), plate.id, 'size.0', 'h'))).toThrow('no variable called h');
  });

  it('say which sketches have to be drawn anew', () => {
    const sketch: SketchFeature = {
      ...createSketch({ origin: [0, 0, 0], normal: [0, 0, 1] }),
      points: [{ id: 'a', at: [0, 0] }, { id: 'b', at: [10, 0] }],
      curves: [{ id: 'ab', kind: 'line', from: 'a', to: 'b' }],
      rules: [{ id: 'r', kind: 'length', points: ['a', 'b'], value: 10 }],
    };
    const doc = withFormula({ ...start(), features: [sketch] }, sketch.id, 'rules.r.value', 'w');
    const { doc: next, sketches } = withCalculations(doc);
    expect([...sketches]).toEqual([[sketch.id, ['r']]]);
    expect((next.features[0] as SketchFeature).rules[0]).toMatchObject({ value: 30 });
    const without = { ...next, features: [{ ...sketch, rules: [], formulas: (next.features[0] as Feature).formulas }] };
    expect(after(without, next).features[0].formulas).toBeUndefined();
  });
});

describe('a design that is rolled back', () => {
  const [a, b, c] = [box([10, 10, 10]), box([10, 10, 10], [5, 0, 0]), box([2, 2, 2], [0, 5, 0])];
  const state = () => useDocument.getState();
  let group = '';

  beforeEach(() => {
    const made = withGroup({ features: [a, b, c], assets: {} }, { op: 'union', inputs: [a.id, b.id], name: 'Both' });
    group = made.id;
    state().load({ id: 'x', name: 'x', updatedAt: 0, doc: made.doc });
    const { features } = made.doc;
    state().roll({ doc: { ...made.doc, features: features.slice(0, 3) }, later: features.slice(3) });
  });

  it('keeps its later steps, also when it is saved', () => {
    expect(state().doc.features).toHaveLength(3);
    expect(wholeDoc(state()).features.map((f) => f.id)).toEqual([a.id, b.id, c.id, group]);
  });

  it('does not lose what later steps need', () => {
    const without = (id: string) => (d: Doc) => ({ ...d, features: d.features.filter((f) => f.id !== id) });
    expect(() => state().apply(without(a.id))).toThrow('Both needs it');
    state().apply(without(c.id));
    expect(wholeDoc(state()).features).toHaveLength(3);
    state().undo();
    expect(wholeDoc(state()).features).toHaveLength(4);
  });

  it('hands on what has become part of something else in the meantime', () => {
    let inner = '';
    state().apply((d) => {
      const made = withGroup(d, { op: 'subtract', inputs: [a.id, c.id], name: 'Cut' });
      inner = made.id;
      return made.doc;
    });
    expect(state().later[0]).toMatchObject({ inputs: [inner, b.id] });
  });

  it('lets steps change places only where they still work', () => {
    const sketch = createSketch({ origin: [0, 0, 0], normal: [0, 0, 1] });
    const post = createExtrusion(sketch.id);
    const list = [a, sketch, post];
    expect(canStandAt(list, post, 1)).toBe(false);
    expect(canStandAt(list, sketch, 0)).toBe(true);
    expect(canStandAt(list, a, 2)).toBe(true);
    expect(canStandAt(list, sketch, 2)).toBe(false);
  });
});
