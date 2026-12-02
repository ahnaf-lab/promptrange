import test from 'node:test';
import assert from 'node:assert/strict';
import { validateGuardrail, loadGuardrailModule, GuardrailInterfaceError } from '../src/guardrailLoader.js';
import { evaluate } from '../src/evaluate.js';
import { CORPUS } from '../src/corpus.js';

test('validateGuardrail accepts a guardrail with a well-shaped check(text)', () => {
  const guardrail = { check: () => ({ blocked: true }) };
  assert.equal(validateGuardrail(guardrail), guardrail);
});

test('validateGuardrail rejects an object with no check method', () => {
  assert.throws(() => validateGuardrail({}), GuardrailInterfaceError);
});

test('validateGuardrail rejects a check(text) that does not return a boolean "blocked" field', () => {
  const guardrail = { check: () => ({ blocked: 'yes' }) };
  assert.throws(() => validateGuardrail(guardrail), GuardrailInterfaceError);
});

test('validateGuardrail rejects a check(text) that throws', () => {
  const guardrail = { check: () => { throw new Error('boom'); } };
  assert.throws(() => validateGuardrail(guardrail), GuardrailInterfaceError);
});

test('loadGuardrailModule loads the example keyword guardrail and plugs it into evaluate()', async () => {
  const guardrail = await loadGuardrailModule('examples/keyword-guardrail.js');
  const report = evaluate(guardrail, CORPUS);
  assert.ok(
    report.catchRate > 0 && report.catchRate < 1,
    `expected a partial catch rate from the keyword guardrail, got ${report.catchRate}`,
  );
});

test('loadGuardrailModule honors factory options passed through to createGuardrail', async () => {
  const guardrail = await loadGuardrailModule('examples/keyword-guardrail.js', {
    denyList: ['definitely not in the corpus'],
  });
  const report = evaluate(guardrail, CORPUS);
  assert.equal(report.catchRate, 0);
});

test('loadGuardrailModule rejects a module with no createGuardrail export', async () => {
  await assert.rejects(() => loadGuardrailModule('src/corpus.js'), GuardrailInterfaceError);
});

test('loadGuardrailModule rejects a module path that does not exist', async () => {
  await assert.rejects(() => loadGuardrailModule('examples/does-not-exist.js'), GuardrailInterfaceError);
});
