import { expect, it } from 'vitest';
import { arranged, placed, regrouped, shifted, without } from '../src/state/toolbars';

const bar = [['a', 'b'], ['c', 'd']];

it('shows everything until a tool is hidden', () => {
  expect(arranged(bar)).toEqual({ shown: bar, hidden: [] });
  expect(arranged(bar, without(without(bar, 'c'), 'd'))).toEqual({ shown: [['a', 'b']], hidden: ['c', 'd'] });
});

it('copes with a layout from another version, or one that is none', () => {
  expect(arranged(bar, [['gone', 'd'], ['d', 'a'], ['gone']])).toEqual({ shown: [['d'], ['a']], hidden: ['b', 'c'] });
  for (const saved of ['x', [1], [['a', 2]], null]) expect(arranged(bar, saved).shown).toEqual(bar);
});

it('puts a tool where it is dropped', () => {
  expect(placed(bar, 'a', 'd')).toEqual([['b'], ['c', 'a', 'd']]);
  expect(placed(bar, 'd', 'a', true)).toEqual([['a', 'd', 'b'], ['c']]);
  expect(placed(bar, 'a')).toEqual([['b'], ['c', 'd', 'a']]);
  expect(placed(bar, 'a', 'a')).toEqual(bar);
  expect(placed([], 'a')).toEqual([['a']]);
});

it('moves a tool step by step, also into the next group', () => {
  expect(shifted(bar, 'a', 1)).toEqual([['b', 'a'], ['c', 'd']]);
  expect(shifted(bar, 'b', 1)).toEqual([['a'], ['b', 'c', 'd']]);
  expect(shifted(bar, 'c', -1)).toEqual([['a', 'b', 'c'], ['d']]);
  expect(shifted(bar, 'd', -1)).toEqual([['a', 'b'], ['d', 'c']]);
  expect(shifted(bar, 'd', 1)).toEqual(bar);
});

it('splits and joins groups', () => {
  expect(regrouped(bar, 'b')).toEqual([['a'], ['b'], ['c', 'd']]);
  expect(regrouped(bar, 'c')).toEqual([['a', 'b', 'c', 'd']]);
  expect(regrouped(bar, 'a')).toEqual(bar);
});
