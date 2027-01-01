import { describe, expect, test } from 'vitest';
import { isNewer, newest } from '../src/app/updates';

const HERE = '2027.0101.7';
const tags = (...names: unknown[]) => names.map((tag_name) => ({ tag_name }));

test.each([
  ['2027.0101.10', '2027.0101.9', true],
  ['2027.0102.0', '2027.0101.9', true],
  ['2028.0101.0', '2027.1231.5', true],
  ['2026.1231.9', '2027.0101.0', false],
  ['2027.0101.0', '2027.0101.0', false],
  // Windows drops the zero.
  ['2027.101.0', '2027.0101.0', false],
])('%s is newer than %s: %s', (a, b, expected) => expect(isNewer(a, b)).toBe(expected));

describe('the version to tell about', () => {
  test('is the newest, whatever order they come in', () => {
    expect(newest(tags('v2027.0102.0', 'v2027.0103.1', 'v2027.0103.0'), HERE)).toBe('2027.0103.1');
  });
  test('is none for somebody who has the newest', () => {
    expect(newest(tags('v2027.0101.7', 'v2027.0101.6'), HERE)).toBeUndefined();
  });
  test('is never anything that is not a version', () => {
    expect(newest([...tags('v9999.0101.0/../../evil', 'nightly', 9, null), {}], HERE)).toBeUndefined();
  });
});
