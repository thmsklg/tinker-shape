export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export type PrimitiveKind =
  | 'box' | 'cylinder' | 'sphere' | 'cone' | 'ring' | 'text' | 'torus' | 'pyramid' | 'triangle' | 'hemisphere'
  | 'polygon' | 'star' | 'thread' | 'nut' | 'gear';

export type GroupOp = 'group' | 'union' | 'subtract' | 'intersect' | 'pattern';

/** Euler order used everywhere: matrix = Rz * Ry * Rx (X applied first). Z is up. */
export const ROTATION_ORDER = 'ZYX';

/** What gives some of a feature's numbers, by where they are in it, such as `depth` or `size.0`. */
export type Formulas = Record<string, string>;

/** A number with a name, given by a number or a formula. */
export type VariableType = 'length' | 'angle' | 'number';

export interface Variable {
  id: string;
  name: string;
  text: string;
  /** Only decides the unit that is shown; a length if there is none. */
  type?: VariableType;
  description?: string;
}

/** What a screw thread and the hole it turns in have in common. */
interface Threaded {
  /** From one turn to the next (mm). */
  pitch: number;
  /** Left free around a screw, by making the hole it turns in wider (mm). */
  clearance: number;
  leftHand?: boolean;
  /** Ends of a screw that narrow, or a hole that opens up, so that it is easy to start. */
  chamfer: boolean;
}

interface BodyBase {
  id: string;
  name: string;
  color: string;
  hole: boolean;
  /** Centre of the body's local bounding box, in parent coordinates (mm). */
  position: Vec3;
  /** Degrees. */
  rotation: Vec3;
  /** Dimensions along the body's own axes (mm), before its edges are rounded. */
  size: Vec3;
  /** Which of the body's own axes are flipped. Applied before rotation. */
  mirror?: [boolean, boolean, boolean];
  formulas?: Formulas;
}

/** A feature that makes a solid. */
export type Body = BodyBase &
  (
    | { kind: 'box' }
    | { kind: 'sphere' }
    /** Without `sides` these are truly round; with it, that many flat faces. */
    | { kind: 'cylinder'; sides?: number }
    | { kind: 'cone'; sides?: number; topRatio: number }
    /** A short tube. Its outer radius is half the width; the wall keeps its thickness in mm. */
    | { kind: 'ring'; sides?: number; thickness: number }
    | { kind: 'text'; text: string }
    /** A tube bent into a circle. `thickness` is how wide the tube is; it is as high as the body. */
    | { kind: 'torus'; thickness: number }
    | { kind: 'pyramid'; sides: number }
    /** A prism on a triangle, the tip at the back. */
    | { kind: 'triangle' }
    | { kind: 'hemisphere' }
    | { kind: 'polygon'; sides: number }
    /** `innerRatio` is how far out the inner corners are, compared to the tips. */
    | { kind: 'star'; points: number; innerRatio: number }
    /** A threaded rod, as wide as its thread. As a hole it cuts one that a rod of this size turns in. */
    | ({ kind: 'thread' } & Threaded)
    /** Its size is that of the outside; `diameter` is that of the rod that turns in it. */
    | ({ kind: 'nut'; diameter: number; outline: 'hexagon' | 'round' } & Threaded)
    /** As wide as its teeth reach. Angles in degrees, lengths in mm. */
    | {
        kind: 'gear'; teeth: number; bore: number; pressureAngle: number;
        /** How far the teeth slant. */
        helix: number;
        /** Taken off the thickness of each tooth, so that two gears turn freely. */
        backlash: number;
      }
    | { kind: 'mesh'; assetId: string }
    /**
     * A sketch given a depth. It follows its sketch, so the document only holds what was done to it
     * since: `position` and `rotation` are added to where the sketch puts it, and `size` is how many
     * times larger it is than the outline. `standing` in features.ts works out the real values.
     */
    | { kind: 'extrude'; sketch: string; depth: number; reverse?: boolean }
    /** Turned around a line of the sketch, or one of its axes through the origin. Degrees. */
    | (Measured & { kind: 'revolve'; sketch: string; axis: string; angle: number; reverse?: boolean })
    /** Led along the lines of another sketch. */
    | (Measured & { kind: 'sweep'; sketch: string; path: string })
    /** From one sketch to the next. */
    | (Measured & { kind: 'loft'; sketch: string; then: string[]; straight?: boolean })
    | {
        kind: 'group';
        op: GroupOp;
        /** Ids of the bodies it combines. */
        inputs: string[];
        /** Where the middle of the result was when it was combined. Inputs are shown relative to it. */
        center?: Vec3;
        /** Size of the combined result before the group was resized. */
        naturalSize: Vec3;
        /** Only for patterns: how the one input is repeated. */
        repeat?: Repeat;
        of?: string;
      }
  );

/** The axes of a sketch itself, as what it can be turned around. */
export const SKETCH_AXES = { across: 'Across', up: 'Upwards' } as const;

/**
 * For shapes whose size only the kernel can tell: the box around the result, in the coordinates of
 * the first sketch. `of` marks what it was measured from, so that it is measured again when that
 * changes.
 */
interface Measured {
  box: Box;
  of?: string;
}

export interface Box {
  center: Vec3;
  size: Vec3;
}

export type Axis = 0 | 1 | 2;

/** How a pattern repeats a part. `count` includes the part itself. */
export type Repeat =
  | { kind: 'line'; rows: { axis: Axis; distance: number; count: number }[] }
  /** Around an axis through the middle of another body, or through the origin. */
  | { kind: 'circle'; axis: Axis; around?: string; angle: number; count: number }
  /** Once more, mirrored in a plane across the axis. */
  | { kind: 'mirror'; axis: Axis; at: number };

/**
 * An edge, named by the faces that meet there. Face names come from the features that made them,
 * so the name still means the same edge after an earlier feature changes.
 */
export interface EdgeRef {
  faces: string[];
  /** Where it is inside the bounding box (0 to 1), if the same faces met at several edges. */
  at?: Vec3;
}

/** A face, named like the faces of an edge. */
export interface FaceRef {
  name: string;
  /** Where its middle is inside the bounding box (0 to 1), if several faces share the name. */
  at?: Vec3;
}

export type EdgeStyle = 'round' | 'flat';

/** A feature that rounds or chamfers edges of a body. */
export interface EdgeFeature {
  id: string;
  kind: 'edges';
  name: string;
  /** Id of the body it changes. */
  target: string;
  style: EdgeStyle;
  /** Radius of a rounded edge or width of a flat one (mm). */
  amount: number;
  edges: 'all' | EdgeRef[];
  formulas?: Formulas;
}

/** A feature that hollows a body out, leaving it open at the given faces. */
export interface ShellFeature {
  id: string;
  kind: 'shell';
  name: string;
  target: string;
  /** Of the walls that stay (mm). */
  thickness: number;
  faces: FaceRef[];
  formulas?: Formulas;
}

/** A feature that tilts faces, such as to get a part out of a mould. */
export interface DraftFeature {
  id: string;
  kind: 'draft';
  name: string;
  target: string;
  /** Degrees. Positive makes the body narrower away from `neutral`. */
  angle: number;
  /** The flat face that keeps its size. */
  neutral: FaceRef;
  faces: FaceRef[];
  formulas?: Formulas;
}

/** A feature that moves a body and turns it around its middle. */
export interface TransformFeature {
  id: string;
  kind: 'transform';
  name: string;
  /** Id of the body it changes. */
  target: string;
  /** In mm, along the axes of the space the body is in. */
  move: Vec3;
  /** Degrees about those axes, applied in the usual order. */
  turn: Vec3;
  formulas?: Formulas;
}

/** Where a sketch lies. */
export interface SketchPlane {
  origin: Vec3;
  normal: Vec3;
  /** The direction of the sketch's first axis, where it is not the usual one. */
  across?: Vec3;
}

/** A flat face that a sketch stays on. */
export interface Support {
  body: string;
  face: FaceRef;
  /** The face no longer exists; the sketch stays where it was last. */
  lost?: boolean;
}

/** An edge of a part that a curve of a sketch follows. */
export interface UsedEdge {
  curve: string;
  body: string;
  edge: EdgeRef;
}

export interface SketchPoint {
  id: string;
  at: Vec2;
}

/** A curve between points, given by their ids. Only what is not construction makes an outline. */
export type Curve = { id: string; construction?: boolean } & (
  | { kind: 'line'; from: string; to: string }
  | { kind: 'circle'; center: string; radius: number }
  /** Anticlockwise. Its radius follows from the points. */
  | { kind: 'arc'; center: string; from: string; to: string }
);

/** Something that has to stay true, whatever else changes. Lengths in mm, angles in degrees. */
export type Rule = { id: string } & (
  | { kind: 'horizontal' | 'vertical'; line: string }
  | { kind: 'parallel' | 'perpendicular' | 'equal' | 'tangent'; of: [string, string] }
  | { kind: 'on'; point: string; curve: string }
  | { kind: 'middle'; point: string; line: string }
  | { kind: 'length'; points: [string, string]; value: number }
  | { kind: 'distance'; point: string; line: string; value: number }
  | { kind: 'diameter' | 'radius'; curve: string; value: number }
  /** From the first line to the second, anticlockwise if positive. */
  | { kind: 'angle'; of: [string, string]; value: number }
  /** Curves that were drawn once more, all at the same distance. */
  | { kind: 'offset'; pairs: OffsetPair[]; value: number }
);

/** A curve and its copy. */
export interface OffsetPair {
  from: string;
  to: string;
  /** 1 if the copy is right of a line or outside of an arc, else -1. */
  side: 1 | -1;
  /** Whether it runs on smoothly into its neighbour at its start and end. */
  ends?: boolean[];
}

/** A flat drawing that other features are made from. Holds how it was last solved. */
export interface SketchFeature {
  id: string;
  kind: 'sketch';
  name: string;
  /** If it lies on a face, in the coordinates of that face's body. */
  plane: SketchPlane;
  on?: Support;
  uses?: UsedEdge[];
  /** An edge it uses is gone, or the rest no longer fits. It stays as it was last. */
  adrift?: boolean;
  /** What its place and the edges were measured from. */
  of?: string;
  points: SketchPoint[];
  curves: Curve[];
  rules: Rule[];
  formulas?: Formulas;
}

/** A feature that changes the shape of a body. */
export type ShapeChange = EdgeFeature | ShellFeature | DraftFeature;

/** A feature that changes a body instead of making one. */
export type ChangeFeature = ShapeChange | TransformFeature;

export type Feature = Body | ChangeFeature | SketchFeature;
export type Extrusion = Extract<Body, { kind: 'extrude' }>;
/** A body made from one or more sketches. */
export type Made = Extract<Body, { sketch: string }>;
export type BodyKind = Body['kind'];
export type Group = Extract<Body, { kind: 'group' }>;

/** An imported triangle mesh. Never mutated once created. */
export interface MeshAsset {
  positions: Float32Array;
  indices: Uint32Array;
}

/** A design: its features in the order they were made. A feature only refers to earlier ones. */
export interface Doc {
  features: Feature[];
  assets: Record<string, MeshAsset>;
  variables?: Variable[];
}

export interface Project {
  id: string;
  name: string;
  updatedAt: number;
  doc: Doc;
}

export const emptyDoc = (): Doc => ({ features: [], assets: {} });
