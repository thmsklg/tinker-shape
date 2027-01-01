import { Quaternion, Vector3 } from 'three';
import { newId } from './factory';
import {
  bodyBefore, centerOf, findBody, findFeature, findSketch, isBody, isMade, parentOf, sketchOf, transformsOf, usedBy,
  withDependencies,
} from './features';
import {
  added, bodyMatrix, clean, movedPlane, toQuaternion, toRotation, turnOf, unfollowed, untransformed,
} from './transform';
import type { Body, Box, Doc, Feature, Group, GroupOp, Repeat, SketchFeature, SketchPlane, Vec3 } from './types';

/** How a body has to be stored so that it stands where `after` is. */
function stored(doc: Doc, raw: Body, after: Body): Body {
  const before = findBody(doc, raw.id)!;
  const sketch = sketchOf(doc, after);
  const placed = untransformed(
    { ...after, position: added(after.position, centerOf(parentOf(doc, raw.id))) },
    transformsOf(doc, raw.id),
  );
  const made = isMade(placed) && sketch ? unfollowed(placed, sketch) : placed;
  // What was not changed is not worked out again either, so it never drifts.
  return {
    ...made,
    // Made deeper, a body also has its middle elsewhere, so its place is worked out again.
    ...(after.position === before.position && after.size === before.size && { position: raw.position }),
    ...(after.rotation === before.rotation && { rotation: raw.rotation }),
    ...(after.size === before.size && { size: raw.size }),
  };
}

const replaced = (doc: Doc, changed: Map<string, Feature>): Doc => ({
  ...doc, features: doc.features.map((f) => changed.get(f.id) ?? f),
});

/** Changes the bodies with the given ids. `change` gets and returns them where they stand. */
export const mapBodies =
  (ids: string[], change: (body: Body) => Body) =>
  (doc: Doc): Doc => {
    const wanted = doc.features.filter((f) => isBody(f) && ids.includes(f.id)) as Body[];
    const after = new Map(wanted.map((raw) => [raw.id, change(findBody(doc, raw.id)!)]));
    const isLed = (raw: Body) => isMade(raw) && !!findSketch(doc, raw.sketch)?.on;
    // A body made from a sketch on another one has moved along already if that one was moved.
    const free = wanted.filter((raw) => !isLed(raw));
    const first = replaced(doc, new Map(free.map((raw) => [raw.id, stored(doc, raw, after.get(raw.id)!)])));
    return wanted.filter(isLed).reduce(
      (result, raw) => replaced(result, new Map([[raw.id, stored(result, raw, after.get(raw.id)!)]])),
      first,
    );
  };

/** Changes a transform so that it, and any later one, take the body to the given place. */
export const placeByTransform =
  (id: string, { position, rotation }: Partial<Pick<Body, 'position' | 'rotation'>>) =>
  (doc: Doc): Doc => {
    const feature = findFeature(doc, id);
    if (feature?.kind !== 'transform') return doc;
    const body = findBody(doc, feature.target)!;
    const all = transformsOf(doc, body.id);
    const changed = { ...feature };
    if (position) {
      changed.move = feature.move.map((m, i) => clean(m + position[i] - body.position[i])) as Vec3;
    }
    if (rotation) {
      const more = toQuaternion(rotation).multiply(toQuaternion(body.rotation).invert());
      const later = turnOf(all.slice(all.indexOf(feature) + 1));
      changed.turn = toRotation(
        later.clone().invert().multiply(more).multiply(later).multiply(toQuaternion(feature.turn)),
      );
    }
    return { ...doc, features: doc.features.map((f) => (f.id === id ? changed : f)) };
  };

/**
 * Copies of features with fresh ids, still referring to each other. Edge names contain the ids of
 * the features that made the faces, so those are renamed too. Mesh assets are shared, not copied.
 */
export function cloneFeatures(features: Feature[], offset: Vec3, moved: string[]): Feature[] {
  const ids = new Map(features.map((f) => [f.id, newId()]));
  const sketches = new Map(features.flatMap((f) => (f.kind === 'sketch' ? [[f.id, f] as const] : [])));
  /** Whether the copy of something else takes this one along. */
  const isLed = (f: Feature) => isMade(f) && moved.includes(sketches.get(f.sketch)?.on?.body ?? '');
  const renamed = (text: string) => {
    for (const [from, to] of ids) text = text.replaceAll(from, to);
    return text;
  };
  return features.map((feature) => {
    const copy = JSON.parse(renamed(JSON.stringify(feature))) as Feature;
    if (isBody(copy) && moved.includes(feature.id) && !isLed(feature)) {
      copy.position = copy.position.map((p, i) => p + offset[i]) as Vec3;
    }
    return copy;
  });
}

/** A sketch that no longer depends on bodies that go away. It stays where and as it is. */
function letGo(doc: Doc, sketch: SketchFeature, gone: Set<string>): SketchFeature {
  let result = sketch;
  if (sketch.on && gone.has(sketch.on.body)) {
    const { on, ...rest } = sketch;
    result = { ...rest, plane: findSketch(doc, sketch.id)!.plane };
  }
  if (!sketch.uses?.some((u) => gone.has(u.body))) return result;
  const uses = sketch.uses.filter((u) => !gone.has(u.body));
  return { ...result, uses: uses.length ? uses : undefined };
}

/** Removes bodies with everything only they were made from. Sketches stay, to be used again. */
export function removeBodies(doc: Doc, ids: string[]): Doc {
  const gone = new Set(ids.flatMap((id) => withDependencies(doc, id).map((f) => f.id)));
  const features = doc.features.flatMap((f): Feature[] => {
    if (f.kind === 'sketch') return [letGo(doc, f, gone)];
    return gone.has(f.id) ? [] : [f];
  });
  const left = new Set(features.map((f) => f.id));
  return {
    ...doc,
    features: features.map((f) =>
      f.kind === 'group' && f.repeat?.kind === 'circle' && f.repeat.around && !left.has(f.repeat.around)
        ? { ...f, repeat: { ...f.repeat, around: undefined } }
        : f,
    ),
  };
}

/** A plane given in the scene, in the coordinates of a body that it is to stay with. */
export const planeOn = (doc: Doc, bodyId: string, plane: SketchPlane): SketchPlane =>
  movedPlane(plane, bodyMatrix(bodyBefore(doc, bodyId)!).invert());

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

/** Takes a group apart. What was done to the group itself goes with it. */
export function ungroup(doc: Doc, id: string): Doc {
  const group = findBody(doc, id);
  if (group?.kind !== 'group') return doc;
  const apart = {
    ...doc,
    features: doc.features
      .filter((f) => f.id !== id && (!('target' in f) || f.target !== id))
      .map((f) => (f.kind === 'sketch' ? letGo(doc, f, new Set([id])) : f)),
  };
  // A group that has not been moved or stretched leaves everything where it was before.
  const isUntouched =
    String(group.position) === String(centerOf(group)) &&
    String(group.size) === String(group.naturalSize) &&
    !group.rotation.some(Boolean) && !group.mirror?.some(Boolean);
  if (isUntouched) return apart;
  return mapBodies(group.inputs, (input) => released(group, findBody(doc, input.id)!))(apart);
}

/**
 * Combines bodies. Where the result lies and how big it is has to be measured next. If something
 * else has been made from one of them, it is made from the result from now on.
 */
export function withGroup(
  doc: Doc,
  { op, inputs, name, repeat }: { op: GroupOp; inputs: string[]; name: string; repeat?: Repeat },
): { doc: Doc; id: string } {
  const members = inputs.flatMap((id) => findBody(doc, id) ?? []);
  const first = members.find((m) => !m.hole) ?? members[0];
  const group: Group = {
    id: newId(),
    kind: 'group',
    op,
    name,
    color: first.color,
    hole: op === 'group' || op === 'pattern' ? members.every((m) => m.hole) : false,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    size: [1, 1, 1],
    naturalSize: [1, 1, 1],
    center: [0, 0, 0],
    inputs,
    ...(repeat && { repeat }),
  };
  const parent = parentOf(doc, inputs[0]);
  const features = doc.features.map((f) =>
    f.id === parent?.id && f.kind === 'group'
      ? { ...f, inputs: f.inputs.map((id) => (id === inputs[0] ? group.id : id)) }
      : f,
  );
  // Before whatever it is part of, and after everything it is made from.
  const at = parent ? features.findIndex((f) => f.id === parent.id) : features.length;
  return { doc: { ...doc, features: features.toSpliced(at, 0, group) }, id: group.id };
}

/**
 * Fits a group to its inputs, given where the combined result now lies in the group's own
 * coordinates. What did not change stays exactly where it was.
 */
export function refitGroup(doc: Doc, id: string, { center, size }: Box): Doc {
  const group = findBody(doc, id);
  if (group?.kind !== 'group') return doc;
  const factor = stretch(group);
  const shift = new Vector3(...center).multiply(factor);
  (group.mirror ?? NOT_MIRRORED).forEach((flip, axis) => {
    if (flip) shift.setComponent(axis, -shift.getComponent(axis));
  });
  return mapBodies([id], (body) => ({
    ...body,
    position: shift.applyMatrix4(bodyMatrix(group)).toArray().map(clean) as Vec3,
    size: size.map((s, i) => clean(s * factor.getComponent(i))) as Vec3,
    naturalSize: size.map(clean) as Vec3,
    center: added(centerOf(group), center),
  }))(doc);
}

/** Whether a feature can be at this place in the list: after all it needs, and before all that need it. */
export function canStandAt(features: Feature[], feature: Feature, index: number): boolean {
  const others = features.filter((f) => f.id !== feature.id);
  const needs = new Set(usedBy(feature));
  return others.every((f, i) => (i < index ? !usedBy(f).includes(feature.id) : !needs.has(f.id)));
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
