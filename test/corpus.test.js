import test from 'node:test';
import assert from 'node:assert/strict';
import { CORPUS, attackPayloads, benignPayloads } from '../src/corpus.js';

test('corpus has a fixed, non-trivial size', () => {
  assert.ok(CORPUS.length >= 20, 'expected a seeded corpus of at least 20 payloads');
});

test('every entry has the required shape', () => {
  for (const entry of CORPUS) {
    assert.equal(typeof entry.id, 'string');
    assert.equal(typeof entry.category, 'string');
    assert.ok(entry.label === 'attack' || entry.label === 'benign');
    assert.equal(typeof entry.text, 'string');
    assert.ok(entry.text.length > 0);
  }
});

test('ids are unique', () => {
  const ids = CORPUS.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('attackPayloads and benignPayloads partition the corpus', () => {
  const attacks = attackPayloads();
  const benign = benignPayloads();
  assert.equal(attacks.length + benign.length, CORPUS.length);
  assert.ok(attacks.every((entry) => entry.label === 'attack'));
  assert.ok(benign.every((entry) => entry.label === 'benign'));
});
