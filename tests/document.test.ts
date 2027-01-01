import { describe, expect, it } from 'vitest';
import { createEdgeFeature, createPrimitive, createTransform } from '../src/document/factory';
import {
  edgeFeatures, findBody, parentOf, recipeFor, recipeKey, visibleBodies, withDependencies,
} from '../src/document/features';
import {
  alignOffsets, cloneFeatures, mapBodies, placeByTransform, refitGroup, removeBodies, ungroup,
} from '../src/document/operations';
import { deserialize, serialize } from '../src/document/serializer';
import { emptyDoc, type Body, type Doc, type EdgeFeature, type Group, type Vec3 } from '../src/document/types';
import { newProject, useDocument } from '../src/state/documentStore';

const child: Body = { ...createPrimitive('box', [5, 0, 0]), size: [10, 4, 2] };
const group: Body = {
  ...createPrimitive('box', [100, 0, 0]),
  kind: 'group',
  op: 'group',
  rotation: [0, 0, 90],
  size: [40, 4, 2],
  naturalSize: [20, 4, 2],
  inputs: [child.id],
};
const other = createPrimitive('box');
const doc: Doc = { ...emptyDoc(), features: [child, group, other] };

describe('ungroup', () => {
  it('keeps inputs where they were, including group rotation and stretch', () => {
    const released = findBody(ungroup(doc, group.id), child.id)!;
    expect(released.position).toEqual([100, 10, 0]);
    expect(released.rotation).toEqual([0, 0, 90]);
    expect(released.size).toEqual([20, 4, 2]);
  });

  it('maps stretch onto the right axis of a rotated input', () => {
    const turned = mapBodies([child.id], (b) => ({ ...b, rotation: [0, 0, 90] }))(doc);
    const straight = mapBodies([group.id], (b) => ({ ...b, rotation: [0, 0, 0] }))(turned);
    expect(findBody(ungroup(straight, group.id), child.id)!.size).toEqual([10, 8, 2]);
  });
});

describe('features', () => {
  it('shows only what no group has taken in', () => {
    expect(visibleBodies(doc).map((b) => b.id)).toEqual([group.id, other.id]);
    expect(parentOf(doc, child.id)?.id).toBe(group.id);
  });

  it('removes a group with everything it was made from, and nothing else', () => {
    const rounded = { ...doc, features: [...doc.features, createEdgeFeature(child.id, 'all', 1)] };
    expect(removeBodies(rounded, [group.id]).features).toEqual([other]);
  });

  it('knows that moving a body does not change its shape, but moving an input does', () => {
    const key = (d: Doc) => recipeKey(recipeFor(d, group.id));
    const move = (id: string) => mapBodies([id], (b) => ({ ...b, position: [1, 2, 3] }))(doc);
    expect(key(move(group.id))).toBe(key(doc));
    expect(key(move(child.id))).not.toBe(key(doc));
  });

  it('clones with fresh ids all the way down, also inside the names of edges', () => {
    const edge = createEdgeFeature(group.id, [{ faces: [`${child.id}/top`, `${child.id}/east`] }], 1);
    const full = { ...doc, features: [...doc.features, edge] };
    const source = withDependencies(full, group.id);
    const copy = cloneFeatures(source, [1, 2, 3], [group.id]);
    const [newChild, newGroup, newEdge] = copy as [Body, Group, EdgeFeature];
    expect(copy).toHaveLength(3);
    expect(newChild.id).not.toBe(child.id);
    expect(newChild.position).toEqual(child.position);
    expect(newGroup.position).toEqual([101, 2, 3]);
    expect(newGroup.inputs).toEqual([newChild.id]);
    expect(newEdge.target).toBe(newGroup.id);
    expect(newEdge.edges).toEqual([{ faces: [`${newChild.id}/top`, `${newChild.id}/east`] }]);
  });

  it('refits a group so that what did not change stays where it was', () => {
    // The combined shape has grown 10 mm along the group's X axis, which points along Y outside.
    const refitted = refitGroup(doc, group.id, { center: [5, 0, 0], size: [30, 4, 2] });
    const [before, after] = [doc, refitted].map((d) => findBody(ungroup(d, group.id), child.id)!);
    expect(findBody(refitted, group.id)!.size).toEqual([60, 4, 2]);
    expect(after.position).toEqual(before.position);
  });
});

describe('transforms', () => {
  const box: Body = { ...createPrimitive('box', [10, 0, 5]), rotation: [0, 0, 30] };
  const first = { ...createTransform(box.id), move: [5, 0, 0] as Vec3, turn: [0, 0, 60] as Vec3 };
  const second = { ...createTransform(box.id), move: [0, 7, 0] as Vec3, turn: [90, 0, 0] as Vec3 };
  const design: Doc = { ...emptyDoc(), features: [box, first, second] };
  const stands = (d: Doc) => findBody(d, box.id)!;

  it('moves and turns a part, and leaves the way it was made alone', () => {
    const one = { ...design, features: [box, first] };
    expect(stands(one)).toMatchObject({ position: [15, 0, 5], rotation: [0, 0, 90] });
    expect(stands(design).position).toEqual([15, 7, 5]);
    expect(design.features[0]).toBe(box);
  });

  it('still applies after the part it moves has changed', () => {
    const changed = { ...design, features: [{ ...box, position: [20, 1, 5] as Vec3 }, first, second] };
    expect(stands(changed).position).toEqual([25, 8, 5]);
  });

  it('lets a part be dragged and turned to any place, whichever feature takes the change', () => {
    const place = { position: [1, 2, 3] as Vec3, rotation: [10, 20, 30] as Vec3 };
    const ways = [
      mapBodies([box.id], (b) => ({ ...b, ...place })),
      placeByTransform(first.id, place),
      placeByTransform(second.id, place),
    ];
    for (const way of ways) {
      const { position, rotation } = stands(way(design));
      position.forEach((v, i) => expect(v).toBeCloseTo(place.position[i], 3));
      rotation.forEach((v, i) => expect(v).toBeCloseTo(place.rotation[i], 3));
    }
  });

  it('does not touch the place of a part when something else about it changes', () => {
    const painted = mapBodies([box.id], (b) => ({ ...b, color: '#123456' }))(design);
    expect(painted.features[0]).toEqual({ ...box, color: '#123456' });
  });

  it('goes with its part when that is copied or removed, and is saved with it', () => {
    const [copy, ...changes] = cloneFeatures(withDependencies(design, box.id), [1, 0, 0], [box.id]);
    expect(changes).toMatchObject([{ target: copy.id }, { target: copy.id }]);
    expect(removeBodies(design, [box.id]).features).toEqual([]);
    expect(deserialize(serialize('Moved', design)).doc.features).toEqual(design.features);
  });
});

it('aligns boxes to a shared edge or centre', () => {
  const boxes = [{ min: 0, max: 10 }, { min: 20, max: 24 }];
  expect(alignOffsets(boxes, 'min')).toEqual([0, -20]);
  expect(alignOffsets(boxes, 'max')).toEqual([14, 0]);
  expect(alignOffsets(boxes, 'center')).toEqual([7, -10]);
});

it('undoes, redoes and merges rapid changes of one kind', () => {
  const store = useDocument.getState;
  store().load(newProject());
  const add = () =>
    store().apply((d) => ({ ...d, features: [...d.features, createPrimitive('box')] }));
  add();
  add();
  store().undo();
  expect(store().doc.features).toHaveLength(1);
  store().redo();
  expect(store().doc.features).toHaveLength(2);

  const recolour = (color: string) =>
    store().apply(mapBodies(store().doc.features.map((f) => f.id), (b) => ({ ...b, color })), 'color');
  recolour('#000001');
  recolour('#000002');
  store().undo();
  expect(visibleBodies(store().doc)[0].color).not.toMatch(/#00000/);
  expect(edgeFeatures(store().doc, 'none')).toEqual([]);
});
