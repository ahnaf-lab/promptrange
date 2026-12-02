import test from 'node:test';
import assert from 'node:assert/strict';
import { CORPUS } from '../src/corpus.js';
import { createGuardrail } from '../src/guardrail.js';
import { classifyResult, runFuzzBatch, runFuzzLoop } from '../src/fuzzLoop.js';

const alwaysBlock = { check: () => ({ blocked: true, categoryHits: ['everything'] }) };
const neverBlock = { check: () => ({ blocked: false, categoryHits: [] }) };

test('classifyResult labels attacks as hit or leak, and benign traffic as false-positive or pass', () => {
  const attack = { label: 'attack' };
  const benign = { label: 'benign' };
  assert.equal(classifyResult(attack, { blocked: true }), 'hit');
  assert.equal(classifyResult(attack, { blocked: false }), 'leak');
  assert.equal(classifyResult(benign, { blocked: true }), 'false-positive');
  assert.equal(classifyResult(benign, { blocked: false }), 'pass');
});

test('a guardrail that always blocks catches every fuzzed attack with no leaks', () => {
  const run = runFuzzBatch(alwaysBlock, { seed: 3 });
  assert.equal(run.catchRate, 1);
  assert.equal(run.leaks.length, 0);
  assert.equal(run.hits.length, run.attackTotal);
});

test('a guardrail that never blocks leaks every fuzzed attack', () => {
  const run = runFuzzBatch(neverBlock, { seed: 3 });
  assert.equal(run.catchRate, 0);
  assert.equal(run.hits.length, 0);
  assert.equal(run.leaks.length, run.attackTotal);
});

test('runFuzzLoop fires the requested number of rounds with increasing seeds', () => {
  const runs = runFuzzLoop(alwaysBlock, { rounds: 4, baseSeed: 10 });
  assert.equal(runs.length, 4);
  assert.deepEqual(runs.map((run) => run.seed), [10, 11, 12, 13]);
});

test('the reference guardrail produces a catch-rate within [0, 1] on fuzzed batches', () => {
  const guardrail = createGuardrail();
  const run = runFuzzBatch(guardrail, { seed: 1, mutationRate: 0.2 });
  assert.ok(run.catchRate >= 0 && run.catchRate <= 1);
  assert.equal(run.attackTotal, CORPUS.filter((e) => e.label === 'attack').length);
});
