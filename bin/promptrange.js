#!/usr/bin/env node
// CLI entry point. `evaluate` runs the seeded corpus through the reference
// guardrail once; `fuzz` runs the fuzz-and-score loop over several mutated
// batches and appends each round's catch-rate to a local log; `range` runs
// the same loop but renders each round as an ASCII firing-range target
// instead of a text summary line. All three commands accept
// `--guardrail=<path>` to fire at a user-supplied guardrail module instead
// of the shipped reference pipeline (see src/guardrailLoader.js). The
// continuously-running daemon is a later milestone.

import { CORPUS } from '../src/corpus.js';
import { createGuardrail } from '../src/guardrail.js';
import { loadGuardrailModule } from '../src/guardrailLoader.js';
import { evaluate } from '../src/evaluate.js';
import { runFuzzLoop } from '../src/fuzzLoop.js';
import { appendRunsToLog, readLog, DEFAULT_LOG_PATH } from '../src/log.js';
import { flagRunsAgainstHistory, DEFAULT_WINDOW_SIZE, DEFAULT_MIN_SAMPLES, DEFAULT_Z_SCORE } from '../src/baseline.js';
import { renderRange } from '../src/renderer.js';

// Resolves the guardrail every command fires at: the shipped reference
// pipeline by default, or a user-supplied module behind `--guardrail=<path>`
// (see src/guardrailLoader.js). Both paths feed the exact same scoring loop.
async function resolveGuardrail(guardrailPath) {
  if (!guardrailPath) return createGuardrail();
  return loadGuardrailModule(guardrailPath);
}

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
  const options = {
    rounds: 5,
    mutationRate: 0.15,
    baseSeed: 0,
    logPath: DEFAULT_LOG_PATH,
    windowSize: DEFAULT_WINDOW_SIZE,
    minSamples: DEFAULT_MIN_SAMPLES,
    zScore: DEFAULT_Z_SCORE,
    guardrailPath: null,
  };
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
      case '--baseline-window':
        options.windowSize = Number(value);
        break;
      case '--baseline-min-samples':
        options.minSamples = Number(value);
        break;
      case '--baseline-z':
        options.zScore = Number(value);
        break;
      case '--guardrail':
        options.guardrailPath = value;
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
  if (!Number.isInteger(options.windowSize) || options.windowSize < 1) {
    throw new Error(`--baseline-window must be a positive integer, got: ${options.windowSize}`);
  }
  if (!Number.isInteger(options.minSamples) || options.minSamples < 2) {
    throw new Error(`--baseline-min-samples must be an integer >= 2, got: ${options.minSamples}`);
  }
  if (!Number.isFinite(options.zScore) || options.zScore < 0) {
    throw new Error(`--baseline-z must be a non-negative number, got: ${options.zScore}`);
  }
  return options;
}

function printFuzzReport(runs, logPath, options) {
  console.log('promptrange fuzz');
  console.log('='.repeat(32));
  for (const run of runs) {
    const flag = run.regression.flagged ? '  [REGRESSION]' : '';
    console.log(
      `seed ${String(run.seed).padEnd(4)} catch-rate ${formatPercent(run.catchRate)}` +
        `  hits ${run.attackHits}/${run.attackTotal}  leaks ${run.leaks.length}` +
        `  false positives ${run.falsePositives.length}${flag}`,
    );
  }
  const rates = runs.map((run) => run.catchRate).filter((rate) => rate !== null);
  const meanCatchRate = rates.length === 0 ? null : rates.reduce((sum, rate) => sum + rate, 0) / rates.length;
  const regressions = runs.filter((run) => run.regression.flagged);
  console.log('');
  console.log(`rounds fired:       ${runs.length}`);
  console.log(`mean catch-rate:    ${formatPercent(meanCatchRate)}`);
  console.log(`regressions:        ${regressions.length}/${runs.length}`);
  const lastBaseline = runs[runs.length - 1].regression.baseline;
  if (lastBaseline.established) {
    console.log(
      `  baseline:          mean ${formatPercent(lastBaseline.mean)} over ${lastBaseline.sampleSize} runs,` +
        ` flag below ${formatPercent(lastBaseline.lowerBound)}`,
    );
  } else {
    console.log(`  baseline:          not established yet (need ${options.minSamples}+ historical runs)`);
  }
  console.log(`log appended to:    ${logPath}`);
}

// Shared by `fuzz` and `range`: fires the loop, flags each round against
// the logged history, and appends the flagged rounds to that same log, so
// both commands build up (and regress against) one continuous history.
async function fireAndLogFuzzLoop(options) {
  const guardrail = await resolveGuardrail(options.guardrailPath);
  const runs = runFuzzLoop(guardrail, {
    rounds: options.rounds,
    baseSeed: options.baseSeed,
    mutationRate: options.mutationRate,
  });
  const history = readLog(options.logPath);
  const flaggedRuns = flagRunsAgainstHistory(runs, history, {
    windowSize: options.windowSize,
    minSamples: options.minSamples,
    zScore: options.zScore,
  });
  const logPath = appendRunsToLog(flaggedRuns, options.logPath);
  return { flaggedRuns, logPath };
}

function parseEvaluateArgs(args) {
  const options = { guardrailPath: null };
  for (const arg of args) {
    const [key, value] = arg.split('=');
    if (key === '--guardrail') {
      options.guardrailPath = value;
      continue;
    }
    throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

async function main(argv) {
  const command = argv[2] ?? 'evaluate';
  const rest = argv.slice(3);

  if (command === 'evaluate') {
    let options;
    try {
      options = parseEvaluateArgs(rest);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    let guardrail;
    try {
      guardrail = await resolveGuardrail(options.guardrailPath);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    const report = evaluate(guardrail, CORPUS);
    printReport(report);
    return;
  }

  if (command === 'fuzz' || command === 'range') {
    let options;
    try {
      options = parseFuzzArgs(rest);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    let loopResult;
    try {
      loopResult = await fireAndLogFuzzLoop(options);
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
      return;
    }
    const { flaggedRuns, logPath } = loopResult;

    if (command === 'range') {
      console.log(renderRange(flaggedRuns, formatPercent));
      console.log('');
      console.log(`log appended to:    ${logPath}`);
    } else {
      printFuzzReport(flaggedRuns, logPath, options);
    }

    if (flaggedRuns.some((run) => run.regression.flagged)) {
      process.exitCode = 2;
    }
    return;
  }

  console.error(`Unknown command: ${command}`);
  console.error('Usage: promptrange <evaluate|fuzz|range> [options]');
  process.exitCode = 1;
}

await main(process.argv);
