import { beforeAll, describe, expect, it } from 'vitest';
import { canRoundEdges, maxEdgeAmount } from '../src/document/edges';
import { createPrimitive } from '../src/document/factory';
import { gearSize } from '../src/document/gears';
import type { Body, PrimitiveKind, Vec3 } from '../src/document/types';
import { Evaluator } from '../src/geometry/evaluate';
import { box, Design } from './design';
import { loadKernels } from './kernel';

let evaluator: Evaluator;
beforeAll(async () => {
  evaluator = new Evaluator(await loadKernels());
});

const made = (kind: PrimitiveKind, patch: object = {}) => ({ ...createPrimitive(kind, [0, 0, 0]), ...patch }) as Body;
const volume = (body: Body) => new Design(evaluator, body).volume(body.id);

describe('simple shapes', () => {
  it('have the volume they should', () => {
    const size: Vec3 = [20, 20, 10];
    expect(volume(made('pyramid', { size }))).toBeCloseTo(4000 / 3, 6);
    expect(volume(made('triangle', { size }))).toBeCloseTo(2000, 6);
    expect(volume(made('hemisphere', { size }))).toBeCloseTo((2 / 3) * Math.PI * 1000, 6);
    expect(volume(made('torus', { size: [20, 20, 4], thickness: 4 }))).toBeCloseTo(2 * Math.PI ** 2 * 8 * 4, 6);
  });

  it('takes the corners of a star and a polygon', () => {
    expect(volume(made('star', { innerRatio: 0.3 }))).toBeLessThan(volume(made('star', { innerRatio: 0.6 })));
    expect(volume(made('polygon', { sides: 3 }))).toBeLessThan(volume(made('polygon', { sides: 12 })));
  });

  const shapes: [PrimitiveKind, object][] = [
    ['pyramid', {}], ['pyramid', { sides: 3 }], ['pyramid', { sides: 7, size: [20, 20, 8] }],
    ['triangle', {}], ['triangle', { size: [20, 17.32, 40] }], ['hemisphere', {}],
    ['polygon', {}], ['polygon', { sides: 3, size: [20, 20, 40] }], ['polygon', { sides: 5, size: [20, 20, 40] }],
    ['star', {}], ['star', { size: [20, 20, 40] }], ['star', { points: 9, innerRatio: 0.7, size: [20, 20, 20] }],
  ];
  it.each(shapes)('rounds every edge of a %s with %o', (kind, patch) => {
    const design = new Design(evaluator, made(kind, patch));
    const body = design.doc.features[0] as Body;
    expect(canRoundEdges(body)).toBe(true);
    const before = design.volume(body.id);
    design.round(body.id, maxEdgeAmount(body) * 0.9);
    expect(design.mesh(body.id).problems).toEqual([]);
    expect(design.volume(body.id)).toBeLessThan(before);
  });
});

describe('threads', () => {
  it('leaves a rod between the core and the full width', () => {
    const thread = volume(made('thread'));
    expect(thread).toBeGreaterThan(Math.PI * 4.188 ** 2 * 20);
    expect(thread).toBeLessThan(Math.PI * 25 * 20);
  });

  it('makes a rod that fits into its nut, and only if it turns the same way', { timeout: 60_000 }, () => {
    const short = { size: [10, 10, 4] as Vec3, chamfer: false };
    const nut = made('nut', { size: [20, 20, 4], chamfer: false });
    const rod = made('thread', short);
    const left = made('thread', { ...short, leftHand: true });
    const overlap = (body: Body) => {
      const design = new Design(evaluator, { ...nut }, body);
      const both = design.group('union', [nut.id, body.id]);
      return volume({ ...nut }) + volume(body) - design.volume(both);
    };
    expect(overlap(rod)).toBeCloseTo(0, 3);
    expect(overlap(left)).toBeGreaterThan(1);
  });

  it('cuts a thread into a shape as a hole, wider than the rod', { timeout: 60_000 }, () => {
    const block = box([20, 20, 8]);
    const hole = made('thread', { size: [10, 10, 8], hole: true });
    const design = new Design(evaluator, block, hole);
    const id = design.group('group', [block.id, hole.id]);
    expect(design.mesh(id).problems).toEqual([]);
    const taken = 20 * 20 * 8 - design.volume(id);
    expect(taken).toBeGreaterThan(volume(made('thread', { size: [10, 10, 8], chamfer: false })));
  });

  it('says so instead of working forever on far too many turns', () => {
    const long = made('thread', { size: [3, 3, 200], pitch: 0.5 });
    const { problems } = new Design(evaluator, long).mesh(long.id);
    expect(problems).toEqual([{ featureId: long.id, message: expect.stringContaining('100 turns') }]);
  });
});

describe('gears', () => {
  it('keeps the size of its teeth when it gets more of them', () => {
    expect(gearSize(2, 18, 8)).toEqual([40, 40, 8]);
    expect(gearSize(2, 30, 8)).toEqual([64, 64, 8]);
  });

  it('has as much material with slanted teeth as with straight ones', () => {
    expect(volume(made('gear', { helix: 30 }))).toBeCloseTo(volume(made('gear')), 0);
  });

  it('turns together with another gear without touching it', { timeout: 60_000 }, () => {
    // Half a tooth on, so that a tooth of one points into a gap of the other.
    const one = made('gear');
    const other = { ...made('gear'), position: [36, 0, 0] as Vec3, rotation: [0, 0, 10] as Vec3 };
    const design = new Design(evaluator, one, other);
    const both = design.group('union', [one.id, other.id]);
    expect(volume(one) + volume(other) - design.volume(both)).toBeCloseTo(0, 3);
  });

  it.each([6, 9, 60])('makes one with %i teeth', (teeth) => {
    expect(volume(made('gear', { teeth, size: gearSize(1, teeth, 5), bore: 2 }))).toBeGreaterThan(0);
  });
});
