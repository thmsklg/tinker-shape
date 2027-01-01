import { createEdgeFeature } from './factory';
import type { Body, Feature } from './types';

/** Opens projects saved by Thinker CAD, which kept a tree of shapes instead of a list of features. */

const FORMAT = 'thinker-cad';
const VERSION = 1;
/** Thinker CAD drew round shapes with 64 flat sides; anything near that was meant to be round. */
const ROUND_FROM_SIDES = 48;

/** Shapes that are called something else here. */
const RENAMED: Record<string, Body['kind']> = { wedge: 'hemisphere', maleThread: 'thread', femaleThread: 'nut' };

type Node = Omit<Body, 'kind'> & {
  kind: Body['kind'] | 'wedge' | 'maleThread' | 'femaleThread';
  clearance?: number;
  outline?: string;
  sides?: number;
  bevel?: number;
  bevelSteps?: number;
  children?: Node[];
};

export const isLegacy = (data: { format?: unknown; version?: unknown; nodes?: unknown }): boolean =>
  data?.format === FORMAT && Number(data.version) <= VERSION && Array.isArray(data.nodes);

/** What threads are called here, and how wide: Thinker CAD makes a rod narrower than it says, by the gap around it. */
function renamed({ kind, clearance = 0, outline, ...node }: Omit<Node, 'sides'>) {
  const isRod = kind === 'maleThread' && !node.hole;
  const [width, depth, height] = node.size;
  return {
    ...node,
    kind: RENAMED[kind] ?? kind,
    ...(isRod && { size: [width - 2 * clearance, depth - 2 * clearance, height] }),
    ...(kind in RENAMED && kind !== 'wedge' && { clearance }),
    ...(outline && { outline: outline === 'hex' ? 'hexagon' : outline }),
  };
}

/** Threads and shapes that are round here have no flat sides, however many there were. */
const keepsSides = ({ kind, sides }: Node): boolean =>
  sides !== undefined && kind !== 'torus' && kind !== 'maleThread' && kind !== 'femaleThread'
  && (sides < ROUND_FROM_SIDES || kind === 'pyramid' || kind === 'polygon');

export function migrateLegacy(nodes: Node[]): Feature[] {
  return nodes.flatMap((node) => {
    const { bevel, bevelSteps, children = [], sides, ...rest } = node;
    const body = {
      ...renamed(rest),
      ...(keepsSides(node) && { sides }),
      ...(rest.kind === 'group' && { inputs: children.map((c) => c.id) }),
    } as Body;
    const edges = bevel
      ? [createEdgeFeature(body.id, 'all', bevel, bevelSteps === 1 ? 'flat' : 'round')]
      : [];
    return [...migrateLegacy(children), body, ...edges];
  });
}
