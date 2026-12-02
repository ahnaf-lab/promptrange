// Generates a fuzzed batch: one mutated variant of every corpus entry,
// produced with a seeded RNG so a given seed always yields the same batch.

import { CORPUS } from './corpus.js';
import { createSeededRandom } from './random.js';
import { mutateText } from './mutate.js';

export function generateFuzzedBatch(corpus = CORPUS, options = {}) {
  const { seed = 0, mutationRate = 0.15 } = options;
  const rng = createSeededRandom(seed);
  return corpus.map((entry) => ({
    ...entry,
    sourceId: entry.id,
    text: mutateText(entry.text, rng, mutationRate),
  }));
}
