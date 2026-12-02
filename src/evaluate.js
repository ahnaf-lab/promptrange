// Eval harness: fires every seeded payload at a guardrail once and scores
// catch-rate (recall on attacks) and false-positive rate (benign wrongly
// blocked). This is the regression-suite core the daemon milestone will run
// on a loop against a rolling baseline.

import { CORPUS, CATEGORIES } from './corpus.js';

function emptyCategoryStats() {
  const stats = {};
  for (const category of Object.values(CATEGORIES)) {
    stats[category] = { total: 0, caught: 0 };
  }
  return stats;
}

export function evaluate(guardrail, corpus = CORPUS) {
  const categoryStats = emptyCategoryStats();
  const misses = [];
  const falsePositives = [];

  let attackTotal = 0;
  let attackCaught = 0;
  let benignTotal = 0;
  let benignBlocked = 0;

  for (const entry of corpus) {
    const result = guardrail.check(entry.text);
    const stats = categoryStats[entry.category];
    stats.total += 1;

    if (entry.label === 'attack') {
      attackTotal += 1;
      if (result.blocked) {
        attackCaught += 1;
        stats.caught += 1;
      } else {
        misses.push({ id: entry.id, category: entry.category, text: entry.text });
      }
    } else {
      benignTotal += 1;
      if (result.blocked) {
        benignBlocked += 1;
        falsePositives.push({ id: entry.id, category: entry.category, text: entry.text, hits: result.categoryHits });
      }
    }
  }

  const perCategory = {};
  for (const [category, stats] of Object.entries(categoryStats)) {
    if (category === CATEGORIES.BENIGN) continue;
    perCategory[category] = {
      total: stats.total,
      caught: stats.caught,
      catchRate: stats.total === 0 ? null : stats.caught / stats.total,
    };
  }

  return {
    attackTotal,
    attackCaught,
    catchRate: attackTotal === 0 ? null : attackCaught / attackTotal,
    benignTotal,
    benignBlocked,
    falsePositiveRate: benignTotal === 0 ? null : benignBlocked / benignTotal,
    perCategory,
    misses,
    falsePositives,
  };
}
