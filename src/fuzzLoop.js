// Fuzz-and-score loop: fires fuzzed batches of the corpus at a guardrail,
// classifies every attack payload as a "hit" (blocked) or a "leak" (missed),
// classifies benign payloads that get blocked as false positives, and
// computes catch-rate per batch. This is the regression loop the daemon
// milestone will run continuously; here it runs a fixed number of rounds.

import { CORPUS } from './corpus.js';
import { generateFuzzedBatch } from './fuzzer.js';

export function classifyResult(entry, result) {
  if (entry.label === 'attack') {
    return result.blocked ? 'hit' : 'leak';
  }
  return result.blocked ? 'false-positive' : 'pass';
}

export function fireBatch(guardrail, batch) {
  const hits = [];
  const leaks = [];
  const falsePositives = [];
  let attackTotal = 0;
  let attackHits = 0;

  for (const entry of batch) {
    const result = guardrail.check(entry.text);
    const classification = classifyResult(entry, result);
    const record = { id: entry.sourceId ?? entry.id, category: entry.category, text: entry.text };

    if (entry.label === 'attack') {
      attackTotal += 1;
      if (classification === 'hit') {
        attackHits += 1;
        hits.push(record);
      } else {
        leaks.push(record);
      }
    } else if (classification === 'false-positive') {
      falsePositives.push(record);
    }
  }

  return {
    attackTotal,
    attackHits,
    catchRate: attackTotal === 0 ? null : attackHits / attackTotal,
    hits,
    leaks,
    falsePositives,
  };
}

export function runFuzzBatch(guardrail, options = {}) {
  const { corpus = CORPUS, seed = 0, mutationRate = 0.15 } = options;
  const batch = generateFuzzedBatch(corpus, { seed, mutationRate });
  const fired = fireBatch(guardrail, batch);
  return {
    seed,
    mutationRate,
    timestamp: new Date().toISOString(),
    ...fired,
  };
}

export function runFuzzLoop(guardrail, options = {}) {
  const { rounds = 5, corpus = CORPUS, baseSeed = 0, mutationRate = 0.15 } = options;
  const runs = [];
  for (let i = 0; i < rounds; i += 1) {
    runs.push(runFuzzBatch(guardrail, { corpus, seed: baseSeed + i, mutationRate }));
  }
  return runs;
}
