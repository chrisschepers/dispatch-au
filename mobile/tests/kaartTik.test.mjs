import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pinBijTik } from '../src/kaartTik.ts';

// 400 points wide over 4 degrees: 100 points per degree.
const a = { id: 'a', lat: -20, lon: 146 };
const b = { id: 'b', lat: -20, lon: 146.4 };

void test('a tap on the glow goes to the nearest pin', () => {
  assert.equal(pinBijTik([a, b], { latitude: -20, longitude: 146.1 }, 4, 400)?.id, 'a');
  assert.equal(pinBijTik([a, b], { latitude: -20, longitude: 146.3 }, 4, 400)?.id, 'b');
});

void test('a tap on the glow away from any pin opens nothing', () => {
  assert.equal(pinBijTik([a], { latitude: -20, longitude: 146.5 }, 4, 400), null);
  assert.equal(pinBijTik([], { latitude: -20, longitude: 146 }, 4, 400), null);
  assert.equal(pinBijTik([a], { latitude: -20, longitude: 146 }, 0, 400), null);
});

void test('a pin that stands on its point is hit at its middle, above the point', () => {
  // 30 points above the place: only a hit when the pin is lifted by 18.
  const tik = { latitude: -20 + 0.3 * Math.cos((20 * Math.PI) / 180), longitude: 146 };
  assert.equal(pinBijTik([a], tik, 4, 400), null);
  assert.equal(pinBijTik([a], tik, 4, 400, 18)?.id, 'a');
});
