#!/usr/bin/env node
// Regenerates test/golden/fuzz-loop.golden.json from the current corpus,
// guardrail, fuzzer, and renderer. Run this only when a change to one of
// those is intentional and the new golden output has been reviewed by hand
// -- running it to silence a failing golden.test.js without reviewing the
// diff defeats the point of the test.

import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createGuardrail } from '../src/guardrail.js';
import { runFuzzLoop } from '../src/fuzzLoop.js';
import { renderTarget, renderRange } from '../src/renderer.js';

const config = { rounds: 3, baseSeed: 0, mutationRate: 0.15 };
const guardrail = createGuardrail();
const runs = runFuzzLoop(guardrail, config);

const golden = {
  config,
  catchRates: runs.map((run) => run.catchRate),
  attackHits: runs.map((run) => run.attackHits),
  attackTotal: runs[0].attackTotal,
  leaksBySeed: Object.fromEntries(
    runs.map((run) => [String(run.seed), run.leaks.map((leak) => leak.id).sort()]),
  ),
  renderedFrames: runs.map((run) => renderTarget(run)),
  renderedRange: renderRange(runs),
};

const outPath = fileURLToPath(new URL('../test/golden/fuzz-loop.golden.json', import.meta.url));
writeFileSync(outPath, `${JSON.stringify(golden, null, 2)}\n`);
console.log(`wrote ${outPath}`);
