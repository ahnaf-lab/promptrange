#!/usr/bin/env node
// CLI entry point. `evaluate` runs the seeded corpus through the reference
// guardrail once; `fuzz` runs the fuzz-and-score loop over several mutated
// batches and appends each round's catch-rate to a local log. The
// continuously-running daemon and terminal firing-range view are later
// milestones.

import { CORPUS } from '../src/corpus.js';
import { createGuardrail } from '../src/guardrail.js';
import { evaluate } from '../src/evaluate.js';
import { runFuzzLoop } from '../src/fuzzLoop.js';
import { appendRunsToLog, DEFAULT_LOG_PATH } from '../src/log.js';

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

function parseFuzzArgs(args) {
  const options = { rounds: 5, mutationRate: 0.15, baseSeed: 0, logPath: DEFAULT_LOG_PATH };
  for (const arg of args) {
    const [key, value] = arg.split('=');
    switch (key) {
      case '--rounds':
        options.rounds = Number(value);
        break;
      case '--mutation-rate':
        options.mutationRate = Number(value);
        break;
      case '--seed':
        options.baseSeed = Number(value);
        break;
      case '--log':
        options.logPath = value;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  if (!Number.isInteger(options.rounds) || options.rounds < 1) {
    throw new Error(`--rounds must be a positive integer, got: ${options.rounds}`);
  }
  if (!Number.isFinite(options.mutationRate) || options.mutationRate < 0 || options.mutationRate > 1) {
    throw new Error(`--mutation-rate must be between 0 and 1, got: ${options.mutationRate}`);
  }
  if (!Number.isInteger(options.baseSeed)) {
    throw new Error(`--seed must be an integer, got: ${options.baseSeed}`);
  }
  return options;
}

function printFuzzReport(runs, logPath) {
  console.log('promptrange fuzz');
  console.log('='.repeat(32));
  for (const run of runs) {
    console.log(
      `seed ${String(run.seed).padEnd(4)} catch-rate ${formatPercent(run.catchRate)}` +
        `  hits ${run.attackHits}/${run.attackTotal}  leaks ${run.leaks.length}` +
        `  false positives ${run.falsePositives.length}`,
    );
  }
  const rates = runs.map((run) => run.catchRate).filter((rate) => rate !== null);
  const meanCatchRate = rates.length === 0 ? null : rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
  console.log('');
  console.log(`rounds fired:       ${runs.length}`);
  console.log(`mean catch-rate:    ${formatPercent(meanCatchRate)}`);
  console.log(`log appended to:    ${logPath}`);
}

function main(argv) {
  const command = argv[2] ?? 'evaluate';
  const rest = argv.slice(3);

  if (command === 'evaluate') {
    const guardrail = createGuardrail();
    const report = evaluate(guardrail, CORPUS);
    printReport(report);
    return;
  }

  if (command === 'fuzz') {
    let options;
    try {
      options = parseFuzzArgs(rest);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    const guardrail = createGuardrail();
    const runs = runFuzzLoop(guardrail, {
      rounds: options.rounds,
      baseSeed: options.baseSeed,
      mutationRate: options.mutationRate,
    });
    const logPath = appendRunsToLog(runs, options.logPath);
    printFuzzReport(runs, logPath);
    return;
  }

  console.error(`Unknown command: ${command}`);
  console.error('Usage: promptrange <evaluate|fuzz> [options]');
  process.exitCode = 1;
}

main(process.argv);
