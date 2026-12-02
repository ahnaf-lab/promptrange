import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { appendRunsToLog, readLog } from '../src/log.js';
import { runFuzzLoop } from '../src/fuzzLoop.js';

const alwaysBlock = { check: () => ({ blocked: true, categoryHits: ['everything'] }) };

function withTempLogPath(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'promptrange-log-test-'));
  try {
    fn(join(dir, 'runs.jsonl'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('reading a log that does not exist yet returns an empty list', () => {
  withTempLogPath((logPath) => {
    assert.deepEqual(readLog(logPath), []);
  });
});

test('appending runs writes one JSON line per run and readLog reads them back', () => {
  withTempLogPath((logPath) => {
    const runs = runFuzzLoop(alwaysBlock, { rounds: 3, baseSeed: 0 });
    appendRunsToLog(runs, logPath);
    const entries = readLog(logPath);
    assert.equal(entries.length, 3);
    assert.deepEqual(entries.map((e) => e.seed), [0, 1, 2]);
    for (const entry of entries) {
      assert.equal(entry.catchRate, 1);
    }
  });
});

test('appending twice accumulates entries instead of overwriting', () => {
  withTempLogPath((logPath) => {
    appendRunsToLog(runFuzzLoop(alwaysBlock, { rounds: 2, baseSeed: 0 }), logPath);
    appendRunsToLog(runFuzzLoop(alwaysBlock, { rounds: 2, baseSeed: 2 }), logPath);
    const entries = readLog(logPath);
    assert.equal(entries.length, 4);
    assert.deepEqual(entries.map((e) => e.seed), [0, 1, 2, 3]);
  });
});
