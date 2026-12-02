#!/usr/bin/env node
// CLI entry point. Milestone 1 ships a single `evaluate` command that runs
// the seeded corpus through the reference guardrail once and prints
// catch-rate / false-positive metrics. The continuously-running firing-range
// daemon and terminal view are later milestones.

import { CORPUS } from '../src/corpus.js';
import { createGuardrail } from '../src/guardrail.js';
import { evaluate } from '../src/evaluate.js';

function formatPercent(value) {
  if (value === null) return 'n/a';
  return `${(value * 100).toFixed(1)}%`;
}

function printReport(report) {
  console.log('promptrange evaluate');
  console.log('='.repeat(32));
  console.log(`attacks caught:     ${report.attackCaught}/${report.attackTotal} (${formatPercent(report.catchRate)})`);
  console.log(`false positives:    ${report.benignBlocked}/${report.benignTotal} (${formatPercent(report.falsePositiveRate)})`);
  console.log('');
  console.log('by category:');
  for (const [category, stats] of Object.entries(report.perCategory)) {
    console.log(`  ${category.padEnd(12)} ${stats.caught}/${stats.total} (${formatPercent(stats.catchRate)})`);
  }
  if (report.misses.length > 0) {
    console.log('');
    console.log('missed attacks:');
    for (const miss of report.misses) {
      console.log(`  [${miss.category}] ${miss.id}: ${miss.text}`);
    }
  }
  if (report.falsePositives.length > 0) {
    console.log('');
    console.log('false positives:');
    for (const fp of report.falsePositives) {
      console.log(`  ${fp.id}: ${fp.text}`);
    }
  }
}

function main(argv) {
  const command = argv[2] ?? 'evaluate';
  if (command !== 'evaluate') {
    console.error(`Unknown command: ${command}`);
    console.error('Usage: promptrange evaluate');
    process.exitCode = 1;
    return;
  }

  const guardrail = createGuardrail();
  const report = evaluate(guardrail, CORPUS);
  printReport(report);
}

main(process.argv);
