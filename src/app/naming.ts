import { useDocument, wholeDoc } from '../state/documentStore';

/** The name of the next feature of a kind, numbered as in Onshape: Sketch 1, Sketch 2. */
export function nextName(label: string): string {
  const numbers = wholeDoc(useDocument.getState()).features.flatMap(({ name }) => {
    const number = name.startsWith(`${label} `) ? Number(name.slice(label.length + 1)) : NaN;
    return Number.isInteger(number) ? [number] : [];
  });
  return `${label} ${Math.max(0, ...numbers) + 1}`;
}
