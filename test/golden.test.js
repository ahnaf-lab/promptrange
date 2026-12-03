// Golden-file test: the fixed seed corpus, fired through the reference
// guardrail at a fixed config, must reproduce an exact catch-rate sequence
// and exact ASCII target frames every run. Both the fuzzer (src/fuzzer.js,
// src/mutate.js, src/random.js) and the renderer (src/renderer.js) are
// deterministic by construction, so this test pins their combined output to
// a committed fixture; any change to the corpus, the guardrail, the fuzz
// mutation logic, or the renderer that alters behavior will make this test
// fail, which is the point of a regression suite.
//
// If a change is intentional, regenerate the fixture with:
//   node scripts/generate-golden.js

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGuardrail } from '../src/guardrail.js';
import { runFuzzLoop } from '../src/fuzzLoop.js';
import { renderTarget, renderRange } from '../src/renderer.js';

const goldenPath = fileURLToPath(new URL('./golden/fuzz-loop.golden.json', import.meta.url));
const golden = JSON.parse(readFileSync(goldenPath, 'utf8'));

function runGoldenLoop() {
  const guardrail = createGuardrail();
  return runFuzzLoop(guardrail, golden.config);
}

test('the fixed corpus and reference guardrail reproduce the exact golden catch-rate sequence', () => {
  const runs = runGoldenLoop();
  assert.deepEqual(runs.map((run) => run.catchRate), golden.catchRates);
  assert.deepEqual(runs.map((run) => run.attackHits), golden.attackHits);
  assert.equal(runs[0].attackTotal, golden.attackTotal);
});

test('the fixed corpus and reference guardrail leak the exact golden set of payload ids per round', () => {
  const runs = runGoldenLoop();
  for (const run of runs) {
    const leakIds = run.leaks.map((leak) => leak.id).sort();
    assert.deepEqual(leakIds, golden.leaksBySeed[String(run.seed)]);
  }
});

test('renderTarget reproduces the exact golden ASCII frame for every round', () => {
  const runs = runGoldenLoop();
  const frames = runs.map((run) => renderTarget(run));
  assert.deepEqual(frames, golden.renderedFrames);
});

test('renderRange reproduces the exact golden multi-round firing-range output', () => {
  const runs = runGoldenLoop();
  assert.equal(renderRange(runs), golden.renderedRange);
});

test('running the golden loop twice in the same process yields byte-identical frames', () => {
  const framesA = runGoldenLoop().map((run) => renderTarget(run));
  const framesB = runGoldenLoop().map((run) => renderTarget(run));
  assert.deepEqual(framesA, framesB);
});
