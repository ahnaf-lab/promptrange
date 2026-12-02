import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeededRandom } from '../src/random.js';

test('same seed produces the same sequence', () => {
  const a = createSeededRandom(42);
  const b = createSeededRandom(42);
  const sequenceA = [a(), a(), a()];
  const sequenceB = [b(), b(), b()];
  assert.deepEqual(sequenceA, sequenceB);
});

test('different seeds produce different sequences', () => {
  const a = createSeededRandom(1);
  const b = createSeededRandom(2);
  assert.notEqual(a(), b());
});

test('values stay within [0, 1)', () => {
  const rng = createSeededRandom(7);
  for (let i = 0; i < 100; i += 1) {
    const value = rng();
    assert.ok(value >= 0 && value < 1, `expected ${value} to be in [0, 1)`);
  }
});
