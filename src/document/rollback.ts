import { findBody, parentOf, rootOf, usedBy } from './features';
import type { Doc, Feature } from './types';

/**
 * A design that is rolled back is a shorter design, with the later steps kept beside it. They come
 * back when it is rolled forward, and have to fit whatever was done in the meantime.
 */

export const whole = (doc: Doc, later: Feature[]): Doc =>
  later.length ? { ...doc, features: [...doc.features, ...later] } : doc;

/** The later steps after a change before them. Throws if the change takes away what they need. */
export function fitted(later: Feature[], before: Doc, after: Doc): Feature[] {
  if (!later.length) return later;
  const has = (doc: Doc, id: string) => doc.features.some((f) => f.id === id);
  return later.map((feature) => {
    if (usedBy(feature).some((id) => has(before, id) && !has(after, id))) {
      throw new Error(`${feature.name} needs it later in the list`);
    }
    if (feature.kind !== 'group') return feature;
    // What has become part of something else meanwhile is there only as that.
    const now = (id: string) => (findBody(after, id) && parentOf(after, id) ? rootOf(after, id) : id);
    const inputs = [...new Set(feature.inputs.map(now))];
    return String(inputs) === String(feature.inputs) ? feature : { ...feature, inputs };
  });
}
