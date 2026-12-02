// Rolling-baseline regression check: tracks catch-rate history and flags a
// run when its catch-rate falls below a confidence band built from that
// history, so a silent guardrail regression (not just a single bad round)
// shows up as a flagged run instead of scrolling past in the log.

export const DEFAULT_WINDOW_SIZE = 20;
export const DEFAULT_MIN_SAMPLES = 3;
export const DEFAULT_Z_SCORE = 2;

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sampleStdDev(values, avg) {
  if (values.length < 2) return 0;
  const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / (values.length - 1);
  return Math.sqrt(variance);
}

// Builds a baseline from the most recent `windowSize` catch-rates. Returns
// `established: false` until at least `minSamples` historical catch-rates
// are available, since a confidence band from one or two points is noise,
// not signal.
export function computeBaseline(catchRates, options = {}) {
  const { windowSize = DEFAULT_WINDOW_SIZE, minSamples = DEFAULT_MIN_SAMPLES, zScore = DEFAULT_Z_SCORE } = options;
  const window = catchRates.slice(-windowSize);

  if (window.length < minSamples) {
    return { established: false, sampleSize: window.length, mean: null, stdDev: null, lowerBound: null, zScore };
  }

  const avg = mean(window);
  const stdDev = sampleStdDev(window, avg);
  const lowerBound = Math.max(0, avg - zScore * stdDev);

  return { established: true, sampleSize: window.length, mean: avg, stdDev, lowerBound, zScore };
}

// Flags a single catch-rate against an already-computed baseline.
export function flagCatchRate(catchRate, baseline) {
  if (!baseline.established) {
    return { flagged: false, reason: 'insufficient-history', baseline };
  }
  if (catchRate === null) {
    return { flagged: false, reason: 'no-attacks', baseline };
  }
  if (catchRate < baseline.lowerBound) {
    return { flagged: true, reason: 'below-confidence-band', baseline };
  }
  return { flagged: false, reason: 'within-band', baseline };
}

// Walks a sequence of new runs against prior history, rebuilding the rolling
// baseline after each run so later runs in the same batch are compared
// against the runs that just fired before them, not just against the log on
// disk — matching how a continuously-running daemon would see its own
// history grow round by round.
export function flagRunsAgainstHistory(runs, history, options = {}) {
  const catchRates = history.map((entry) => entry.catchRate).filter((rate) => rate !== null && rate !== undefined);
  const flagged = [];

  for (const run of runs) {
    const baseline = computeBaseline(catchRates, options);
    const result = flagCatchRate(run.catchRate, baseline);
    flagged.push({ ...run, regression: result });
    if (run.catchRate !== null && run.catchRate !== undefined) {
      catchRates.push(run.catchRate);
    }
  }

  return flagged;
}
