import test from 'node:test';
import assert from 'node:assert/strict';
import { computeBaseline, flagCatchRate, flagRunsAgainstHistory } from '../src/baseline.js';

test('computeBaseline is not established with fewer than minSamples historical rates', () => {
  const baseline = computeBaseline([1, 1], { minSamples: 3 });
  assert.equal(baseline.established, false);
  assert.equal(baseline.sampleSize, 2);
  assert.equal(baseline.lowerBound, null);
});

test('computeBaseline builds a mean and a lower bound once minSamples is met', () => {
  const baseline = computeBaseline([0.8, 0.8, 0.8, 0.8], { minSamples: 3, zScore: 2 });
  assert.equal(baseline.established, true);
  assert.equal(baseline.sampleSize, 4);
  assert.equal(baseline.mean, 0.8);
  assert.equal(baseline.stdDev, 0);
  assert.equal(baseline.lowerBound, 0.8);
});

test('computeBaseline only looks at the most recent windowSize samples', () => {
  const history = [0, 0, 0, 0.9, 0.9, 0.9, 0.9, 0.9];
  const baseline = computeBaseline(history, { windowSize: 5, minSamples: 3 });
  assert.equal(baseline.sampleSize, 5);
  assert.ok(baseline.mean > 0.5, 'should exclude the old zero-catch-rate samples outside the window');
});

test('computeBaseline clamps the lower bound at 0', () => {
  const baseline = computeBaseline([0.05, 0.1, 0.02], { minSamples: 3, zScore: 100 });
  assert.equal(baseline.lowerBound, 0);
});

test('flagCatchRate does not flag while history is insufficient', () => {
  const baseline = computeBaseline([1], { minSamples: 3 });
  const result = flagCatchRate(0, baseline);
  assert.equal(result.flagged, false);
  assert.equal(result.reason, 'insufficient-history');
});

test('flagCatchRate flags a catch-rate below the band and clears one inside it', () => {
  const baseline = computeBaseline([0.9, 0.9, 0.9, 0.9], { minSamples: 3, zScore: 1 });
  assert.equal(flagCatchRate(0.1, baseline).flagged, true);
  assert.equal(flagCatchRate(0.9, baseline).flagged, false);
});

test('flagCatchRate treats a null catch-rate (no attacks fired) as unflaggable', () => {
  const baseline = computeBaseline([0.9, 0.9, 0.9], { minSamples: 3 });
  const result = flagCatchRate(null, baseline);
  assert.equal(result.flagged, false);
  assert.equal(result.reason, 'no-attacks');
});

test('flagRunsAgainstHistory flags a sudden drop against a stable history', () => {
  const history = [
    { catchRate: 0.9 },
    { catchRate: 0.92 },
    { catchRate: 0.88 },
    { catchRate: 0.91 },
  ];
  const runs = [
    { catchRate: 0.9 },
    { catchRate: 0.1 },
  ];
  const flagged = flagRunsAgainstHistory(runs, history, { minSamples: 3, zScore: 2 });
  assert.equal(flagged.length, 2);
  assert.equal(flagged[0].regression.flagged, false);
  assert.equal(flagged[1].regression.flagged, true);
});

test('flagRunsAgainstHistory folds earlier runs in the same batch into later baselines', () => {
  const runs = [
    { catchRate: 0.9 },
    { catchRate: 0.9 },
    { catchRate: 0.9 },
    { catchRate: 0.1 },
  ];
  const flagged = flagRunsAgainstHistory(runs, [], { minSamples: 3, zScore: 2 });
  assert.equal(flagged[2].regression.flagged, false, 'third run still has no established baseline yet');
  assert.equal(flagged[3].regression.baseline.established, true);
  assert.equal(flagged[3].regression.flagged, true);
});

test('flagRunsAgainstHistory does not mutate the input runs or history', () => {
  const history = [{ catchRate: 0.9 }, { catchRate: 0.9 }, { catchRate: 0.9 }];
  const runs = [{ catchRate: 0.9, seed: 7 }];
  flagRunsAgainstHistory(runs, history);
  assert.equal(runs[0].regression, undefined);
  assert.equal(history.length, 3);
});
