// Local append-only run log (JSON Lines). Each fuzz-loop round appends one
// summary line, so catch-rate can be tracked over time across many runs
// without replaying the full payload text that `runFuzzBatch` returns.

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const DEFAULT_LOG_PATH = 'promptrange-log.jsonl';

function summarize(run) {
  return {
    timestamp: run.timestamp,
    seed: run.seed,
    mutationRate: run.mutationRate,
    attackTotal: run.attackTotal,
    attackHits: run.attackHits,
    catchRate: run.catchRate,
    leakCount: run.leaks.length,
    falsePositiveCount: run.falsePositives.length,
    regressionFlagged: run.regression?.flagged ?? false,
  };
}

export function appendRunsToLog(runs, logPath = DEFAULT_LOG_PATH) {
  const target = resolve(logPath);
  mkdirSync(dirname(target), { recursive: true });
  const lines = runs.map((run) => JSON.stringify(summarize(run))).join('\n') + '\n';
  appendFileSync(target, lines, 'utf8');
  return target;
}

export function readLog(logPath = DEFAULT_LOG_PATH) {
  const target = resolve(logPath);
  if (!existsSync(target)) return [];
  const content = readFileSync(target, 'utf8').trim();
  if (content === '') return [];
  return content.split('\n').map((line) => JSON.parse(line));
}
