import type {
  Body, Box, DraftFeature, EdgeFeature, EdgeRef, EdgeStyle, Extrusion, FaceRef, Made, PrimitiveKind, ShellFeature,
  SketchFeature, SketchPlane, TransformFeature, Vec3,
} from './types';

// Not crypto.randomUUID: browsers withhold it on plain http, as when opening the app over a LAN.
export const newId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );

export const PRIMITIVES: Record<PrimitiveKind, { label: string; color: string; size: Vec3 }> = {
  box: { label: 'Box', color: '#e5484d', size: [20, 20, 20] },
  cylinder: { label: 'Cylinder', color: '#f28c28', size: [20, 20, 20] },
  sphere: { label: 'Sphere', color: '#2e8fe0', size: [20, 20, 20] },
  cone: { label: 'Cone', color: '#8e5bd9', size: [20, 20, 20] },
  ring: { label: 'Ring', color: '#d6409f', size: [20, 20, 5] },
  // Width is replaced by the measured width of the text.
  text: { label: 'Text', color: '#30a46c', size: [40, 10, 4] },
};

export function createPrimitive(kind: PrimitiveKind, position: Vec3 = [0, 0, 10]): Body {
  const { label, color, size } = PRIMITIVES[kind];
  const base = {
    id: newId(),
    name: label,
    color,
    hole: false,
    position,
    rotation: [0, 0, 0] as Vec3,
    size: [...size] as Vec3,
  };
  switch (kind) {
    case 'cone':
      return { ...base, kind, topRatio: 0 };
    case 'ring':
      return { ...base, kind, thickness: 3 };
    case 'text':
      return { ...base, kind, text: 'TEXT' };
    default:
      return { ...base, kind };
  }
}

export const EDGE_STYLES: Record<EdgeStyle, string> = {
  round: 'Rounded edges',
  flat: 'Chamfered edges',
};

export const createEdgeFeature = (
  target: string,
  edges: 'all' | EdgeRef[],
  amount: number,
  style: EdgeStyle = 'round',
): EdgeFeature => ({ id: newId(), kind: 'edges', name: EDGE_STYLES[style], target, style, amount, edges });

/** Colour and depth (mm) a new extrusion starts with. */
const EXTRUSION = { color: '#9aa4b2', depth: 20 };

export const createSketch = (plane: SketchPlane, name = 'Sketch'): SketchFeature => ({
  id: newId(), kind: 'sketch', name, plane, points: [], curves: [], rules: [],
});

const madeBase = (name: string) => ({
  id: newId(),
  name,
  color: EXTRUSION.color,
  hole: false,
  position: [0, 0, 0] as Vec3,
  rotation: [0, 0, 0] as Vec3,
  // Of what the sketch makes.
  size: [1, 1, 1] as Vec3,
});
const UNMEASURED: Box = { center: [0, 0, 0], size: [1, 1, 1] };

export const createExtrusion = (sketch: string, name = 'Extrude'): Extrusion => ({
  ...madeBase(name), kind: 'extrude', sketch, depth: EXTRUSION.depth,
});

export const createRevolve = (sketch: string, axis: string, name = 'Revolve'): Made => ({
  ...madeBase(name), kind: 'revolve', sketch, axis, angle: 360, box: UNMEASURED,
});

export const createSweep = (sketch: string, path: string, name = 'Sweep'): Made => ({
  ...madeBase(name), kind: 'sweep', sketch, path, box: UNMEASURED,
});

export const createLoft = ([sketch, ...then]: string[], name = 'Loft'): Made => ({
  ...madeBase(name), kind: 'loft', sketch, then, box: UNMEASURED,
});

/** Wall (mm) and angle (degrees) that new ones start with. */
const FIRST_WALL = 2;
const FIRST_DRAFT = 5;

export const createShell = (target: string, faces: FaceRef[]): ShellFeature => ({
  id: newId(), kind: 'shell', name: 'Shell', target, thickness: FIRST_WALL, faces,
});

export const createDraft = (target: string, neutral: FaceRef, faces: FaceRef[]): DraftFeature => ({
  id: newId(), kind: 'draft', name: 'Draft', target, angle: FIRST_DRAFT, neutral, faces,
});

export const createTransform = (target: string): TransformFeature => ({
  id: newId(), kind: 'transform', name: 'Transform', target, move: [0, 0, 0], turn: [0, 0, 0],
});
