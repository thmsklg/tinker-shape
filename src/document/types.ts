export type Vec3 = [number, number, number];

export type PrimitiveKind = 'box' | 'cylinder' | 'sphere' | 'cone' | 'ring' | 'text';

export type GroupOp = 'group' | 'union' | 'subtract' | 'intersect';

/** Euler order used everywhere: matrix = Rz * Ry * Rx (X applied first). Z is up. */
export const ROTATION_ORDER = 'ZYX';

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
    | { kind: 'mesh'; assetId: string }
    | {
        kind: 'group';
        op: GroupOp;
        /** Ids of the bodies it combines, which are positioned relative to the group's centre. */
        inputs: string[];
        /** Size of the combined result before the group was resized. */
        naturalSize: Vec3;
      }
  );

/**
 * An edge, named by the faces that meet there. Face names come from the features that made them,
 * so the name still means the same edge after an earlier feature changes.
 */
export interface EdgeRef {
  faces: string[];
  /** Where it is inside the bounding box (0 to 1), if the same faces met at several edges. */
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
}

export type Feature = Body | EdgeFeature;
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
}

export interface Project {
  id: string;
  name: string;
  updatedAt: number;
  doc: Doc;
}

export const emptyDoc = (): Doc => ({ features: [], assets: {} });
