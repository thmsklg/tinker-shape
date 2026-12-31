import { Quaternion, Vector3 } from 'three';
import { newId } from './factory';
import { findBody, isBody, withDependencies } from './features';
import { bodyMatrix, clean, toQuaternion, toRotation } from './transform';
import type { Body, Doc, Feature, Group, Vec3 } from './types';

/** Changes the bodies with the given ids. */
export const mapBodies =
  (ids: string[], change: (body: Body) => Body) =>
  (doc: Doc): Doc => ({
    ...doc,
    features: doc.features.map((f) => (isBody(f) && ids.includes(f.id) ? change(f) : f)),
  });

/**
 * Copies of features with fresh ids, still referring to each other. Edge names contain the ids of
 * the features that made the faces, so those are renamed too. Mesh assets are shared, not copied.
 */
export function cloneFeatures(features: Feature[], offset: Vec3, moved: string[]): Feature[] {
  const ids = new Map(features.map((f) => [f.id, newId()]));
  const renamed = (text: string) => {
    for (const [from, to] of ids) text = text.replaceAll(from, to);
    return text;
  };
  return features.map((feature) => {
    const copy = JSON.parse(renamed(JSON.stringify(feature))) as Feature;
    if (isBody(copy) && moved.includes(feature.id)) {
      copy.position = copy.position.map((p, i) => p + offset[i]) as Vec3;
    }
    return copy;
  });
}

/** Removes bodies together with everything only they were made from. */
export function removeBodies(doc: Doc, ids: string[]): Doc {
  const gone = new Set(ids.flatMap((id) => withDependencies(doc, id).map((f) => f.id)));
  return { ...doc, features: doc.features.filter((f) => !gone.has(f.id)) };
}

type Flags = NonNullable<Body['mirror']>;

const NOT_MIRRORED: Flags = [false, false, false];

/** The rotation as seen in a mirror that flips `axis`: turns about the other two axes reverse. */
function reflect({ x, y, z, w }: Quaternion, axis: number): Quaternion {
  const sign = [0, 1, 2].map((i) => (i === axis ? 1 : -1));
  return new Quaternion(x * sign[0], y * sign[1], z * sign[2], w);
}

/**
 * Mirrors a body in the plane where coordinate `axis` equals `at`. A reflected rotation is the
 * mirrored rotation applied to the mirrored shape, so no other distortion is ever needed.
 */
export function mirrorBody(body: Body, axis: 0 | 1 | 2, at: number): Body {
  const position = [...body.position] as Vec3;
  position[axis] = clean(2 * at - position[axis]);
  return {
    ...body,
    position,
    rotation: toRotation(reflect(toQuaternion(body.rotation), axis)),
    mirror: (body.mirror ?? NOT_MIRRORED).map((m, i) => (i === axis ? !m : m)) as Flags,
  };
}

/** How much a group has been stretched since it was made. */
const stretch = (group: Group): Vector3 =>
  new Vector3(...(group.size.map((s, i) => s / group.naturalSize[i]) as Vec3));

/**
 * An input as it stands in the group's parent space. Exact unless the group was stretched
 * unevenly while the input is rotated off-axis: that would need shear, which bodies cannot
 * express, so such inputs are approximated.
 */
function released(group: Group, input: Body): Body {
  const factor = stretch(group);
  const flipped = group.mirror ?? NOT_MIRRORED;
  const rotation = toQuaternion(input.rotation);
  const size = input.size.map((s, axis) => {
    const direction = new Vector3().setComponent(axis, 1).applyQuaternion(rotation);
    return clean(s * direction.multiply(factor).length());
  }) as Vec3;
  const local = new Vector3(...input.position).multiply(factor);
  let turned = rotation;
  flipped.forEach((flip, axis) => {
    if (!flip) return;
    local.setComponent(axis, -local.getComponent(axis));
    turned = reflect(turned, axis);
  });
  return {
    ...input,
    size,
    position: local.applyMatrix4(bodyMatrix(group)).toArray().map(clean) as Vec3,
    rotation: toRotation(toQuaternion(group.rotation).multiply(turned)),
    mirror: (input.mirror ?? NOT_MIRRORED).map((m, i) => m !== flipped[i]) as Flags,
  };
}

/** Takes a group apart. Edge features of the group itself go with it. */
export function ungroup(doc: Doc, id: string): Doc {
  const group = findBody(doc, id);
  if (group?.kind !== 'group') return doc;
  return mapBodies(group.inputs, (input) => released(group, input))({
    ...doc,
    features: doc.features.filter((f) => f.id !== id && !(f.kind === 'edges' && f.target === id)),
  });
}

export interface GroupLayout {
  center: Vec3;
  size: Vec3;
}

/**
 * Fits a group to its inputs after one of them has changed, given where the combined result now
 * lies in the group's own coordinates. What did not change stays exactly where it was.
 */
export function refitGroup(doc: Doc, id: string, { center, size }: GroupLayout): Doc {
  const group = findBody(doc, id);
  if (group?.kind !== 'group') return doc;
  const factor = stretch(group);
  const shift = new Vector3(...center).multiply(factor);
  (group.mirror ?? NOT_MIRRORED).forEach((flip, axis) => {
    if (flip) shift.setComponent(axis, -shift.getComponent(axis));
  });
  const recentred = mapBodies(group.inputs, (input) => ({
    ...input,
    position: input.position.map((p, i) => p - center[i]) as Vec3,
  }))(doc);
  return mapBodies([id], (body) => ({
    ...body,
    position: shift.applyMatrix4(bodyMatrix(group)).toArray().map(clean) as Vec3,
    size: size.map((s, i) => clean(s * factor.getComponent(i))) as Vec3,
    naturalSize: size.map(clean) as Vec3,
  }))(recentred);
}

export type AlignMode = 'min' | 'center' | 'max';

/** Offsets that line up boxes along one axis, relative to the box around all of them. */
export function alignOffsets(
  boxes: { min: number; max: number }[],
  mode: AlignMode,
): number[] {
  const lo = Math.min(...boxes.map((b) => b.min));
  const hi = Math.max(...boxes.map((b) => b.max));
  return boxes.map((b) => {
    if (mode === 'min') return lo - b.min;
    if (mode === 'max') return hi - b.max;
    return (lo + hi - b.min - b.max) / 2;
  });
}
