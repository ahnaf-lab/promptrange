import test from 'node:test';
import assert from 'node:assert/strict';
import { attackPayloads } from '../src/corpus.js';
import { HIT_MARK, LEAK_MARK, renderTarget, renderRange } from '../src/renderer.js';

// Strips the trailing blank line + legend + scar-count line, which contain
// literal "X"/"#" characters as documentation rather than as marks, so mark
// counts can be checked against just the target grid itself.
function gridOnly(output) {
  return output.split('\n').slice(0, -3).join('\n');
}

function makeRun({ seed = 0, leakIds = [], regression } = {}) {
  const attacks = attackPayloads();
  const hits = [];
  const leaks = [];
  for (const entry of attacks) {
    const record = { id: entry.id, category: entry.category, text: entry.text };
    if (leakIds.includes(entry.id)) {
      leaks.push(record);
    } else {
      hits.push(record);
    }
  }
  return {
    seed,
    catchRate: hits.length / attacks.length,
    attackTotal: attacks.length,
    attackHits: hits.length,
    hits,
    leaks,
    falsePositives: [],
    regression: regression ?? { flagged: false },
  };
}

test('renderTarget is deterministic for the same run', () => {
  const run = makeRun({ leakIds: ['inj-001', 'pii-003'] });
  assert.equal(renderTarget(run), renderTarget(run));
});

test('renderTarget marks every leaked payload with LEAK_MARK and no hit mark is lost', () => {
  const run = makeRun({ leakIds: ['inj-001', 'jb-004'] });
  const grid = gridOnly(renderTarget(run));
  const leakCount = grid.split('').filter((ch) => ch === LEAK_MARK).length;
  const hitCount = grid.split('').filter((ch) => ch === HIT_MARK).length;
  assert.equal(leakCount, 2);
  assert.equal(hitCount, run.hits.length);
});

test('a run with no leaks renders only hit marks on the target', () => {
  const run = makeRun({ leakIds: [] });
  const grid = gridOnly(renderTarget(run));
  assert.ok(!grid.includes(LEAK_MARK));
  assert.equal(grid.split('').filter((ch) => ch === HIT_MARK).length, run.hits.length);
});

test('a different set of leaks produces a visibly different render', () => {
  const runA = makeRun({ leakIds: ['inj-001'] });
  const runB = makeRun({ leakIds: ['pii-008'] });
  assert.notEqual(renderTarget(runA), renderTarget(runB));
});

test('renderRange renders one section per round, each containing its seed', () => {
  const runs = [makeRun({ seed: 5 }), makeRun({ seed: 6, leakIds: ['jb-002'] })];
  const output = renderRange(runs);
  assert.ok(output.includes('seed 5'));
  assert.ok(output.includes('seed 6'));
  assert.equal(output.split('round seed').length - 1, 2);
});
