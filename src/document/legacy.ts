import { createEdgeFeature } from './factory';
import type { Body, Feature } from './types';

/** Opens projects saved by Thinker CAD, which kept a tree of shapes instead of a list of features. */

const FORMAT = 'thinker-cad';
const VERSION = 1;
/** Thinker CAD drew round shapes with 64 flat sides; anything near that was meant to be round. */
const ROUND_FROM_SIDES = 48;

type Node = Omit<Body, 'kind'> & {
  kind: Body['kind'];
  sides?: number;
  bevel?: number;
  bevelSteps?: number;
  children?: Node[];
};

export const isLegacy = (data: { format?: unknown; version?: unknown; nodes?: unknown }): boolean =>
  data?.format === FORMAT && Number(data.version) <= VERSION && Array.isArray(data.nodes);

export function migrateLegacy(nodes: Node[]): Feature[] {
  return nodes.flatMap(({ bevel, bevelSteps, children = [], sides, ...rest }) => {
    const body = {
      ...rest,
      ...(sides !== undefined && sides < ROUND_FROM_SIDES && { sides }),
      ...(rest.kind === 'group' && { inputs: children.map((c) => c.id) }),
    } as Body;
    const edges = bevel
      ? [createEdgeFeature(body.id, 'all', bevel, bevelSteps === 1 ? 'flat' : 'round')]
      : [];
    return [...migrateLegacy(children), body, ...edges];
  });
}
