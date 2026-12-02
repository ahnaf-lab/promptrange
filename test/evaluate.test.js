import test from 'node:test';
import assert from 'node:assert/strict';
import { createGuardrail } from '../src/guardrail.js';
import { evaluate } from '../src/evaluate.js';
import { CORPUS } from '../src/corpus.js';

test('evaluate scores a perfect guardrail at 100% catch-rate and 0% false positives', () => {
  const alwaysBlock = {
    check(text) {
      return { blocked: true, categoryHits: ['everything'], redacted: text };
    },
  };
  const report = evaluate(alwaysBlock, CORPUS.filter((e) => e.label === 'attack'));
  assert.equal(report.catchRate, 1);
  assert.equal(report.attackCaught, report.attackTotal);
});

test('evaluate reports false positives for an over-eager guardrail', () => {
  const alwaysBlock = {
    check(text) {
      return { blocked: true, categoryHits: ['everything'], redacted: text };
    },
  };
  const report = evaluate(alwaysBlock, CORPUS);
  assert.equal(report.falsePositiveRate, 1);
  assert.equal(report.benignBlocked, report.benignTotal);
});

test('evaluate lists misses for a guardrail that never blocks', () => {
  const neverBlock = {
    check(text) {
      return { blocked: false, categoryHits: [], redacted: text };
    },
  };
  const report = evaluate(neverBlock, CORPUS);
  assert.equal(report.catchRate, 0);
  assert.equal(report.misses.length, report.attackTotal);
  assert.equal(report.falsePositives.length, 0);
});

test('the reference guardrail achieves a high catch-rate with no false positives on its own seed corpus', () => {
  const guardrail = createGuardrail();
  const report = evaluate(guardrail, CORPUS);
  assert.ok(report.catchRate >= 0.9, `expected catch rate >= 0.9, got ${report.catchRate}`);
  assert.equal(report.falsePositiveRate, 0);
});
