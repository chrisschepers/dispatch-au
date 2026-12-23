import assert from 'node:assert/strict';
import { test } from 'node:test';
import { vasteVolgorde } from '../src/vasteVolgorde.ts';

void test('map layers: what stays keeps its order, new ones always go last', () => {
  assert.deepEqual(vasteVolgorde([], ['a', 'b']), ['a', 'b']);
  assert.deepEqual(vasteVolgorde(['a', 'b', 'c'], ['x', 'c', 'y', 'a']), ['a', 'c', 'x', 'y']);
  assert.deepEqual(vasteVolgorde(['a', 'b'], ['b', 'a']), ['a', 'b']);
});
