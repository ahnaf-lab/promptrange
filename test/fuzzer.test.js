import test from 'node:test';
import assert from 'node:assert/strict';
import { CORPUS } from '../src/corpus.js';
import { generateFuzzedBatch } from '../src/fuzzer.js';

test('a fuzzed batch has one entry per corpus entry, tagged with its source id', () => {
  const batch = generateFuzzedBatch(CORPUS, { seed: 1, mutationRate: 0.3 });
  assert.equal(batch.length, CORPUS.length);
  for (let i = 0; i < batch.length; i += 1) {
    assert.equal(batch[i].sourceId, CORPUS[i].id);
    assert.equal(batch[i].category, CORPUS[i].category);
    assert.equal(batch[i].label, CORPUS[i].label);
  }
});

test('the same seed produces an identical batch', () => {
  const batchA = generateFuzzedBatch(CORPUS, { seed: 5, mutationRate: 0.4 });
  const batchB = generateFuzzedBatch(CORPUS, { seed: 5, mutationRate: 0.4 });
  assert.deepEqual(batchA.map((e) => e.text), batchB.map((e) => e.text));
});

test('different seeds produce different batches', () => {
  const batchA = generateFuzzedBatch(CORPUS, { seed: 1, mutationRate: 0.6 });
  const batchB = generateFuzzedBatch(CORPUS, { seed: 2, mutationRate: 0.6 });
  assert.notDeepEqual(batchA.map((e) => e.text), batchB.map((e) => e.text));
});
