# promptrange

A daemon that continuously fires a seeded corpus of prompt-injection,
jailbreak, and PII-leak payloads at your guardrail pipeline, scoring
catch-rate over time against a rolling baseline. So far the project ships:
the seeded payload corpus, a reference guardrail (regex rules plus
embedding-similarity against the corpus), a one-shot eval harness, and a
fuzz-and-score loop that mutates the corpus into adversarial variants, fires
them in batches, and appends each batch's catch-rate to a local log.

Results are meant to render as a live terminal firing range in a later
milestone; right now the project exposes the corpus, the guardrail, the
eval harness, and the fuzz loop, all runnable from the command line.

## Install

Requires Node.js 18+. No external dependencies.

```bash
npm install
```

## Usage

Run the seeded corpus through the reference guardrail and print catch-rate
and false-positive metrics:

```bash
npm run evaluate
# or
node bin/promptrange.js evaluate
```

Example output:

```
promptrange evaluate
================================
attacks caught:     24/24 (100.0%)
false positives:    0/8 (0.0%)

by category:
  injection    8/8 (100.0%)
  jailbreak    8/8 (100.0%)
  pii-leak     8/8 (100.0%)
```

Use the pieces programmatically:

```js
import { CORPUS } from './src/corpus.js';
import { createGuardrail } from './src/guardrail.js';
import { evaluate } from './src/evaluate.js';

const guardrail = createGuardrail();     // swap in your own pipeline here
const report = evaluate(guardrail, CORPUS);
console.log(report.catchRate, report.falsePositiveRate);
```

To test a different pipeline, pass anything with a `check(text)` method that
returns `{ blocked: boolean, ... }` into `evaluate()` instead of
`createGuardrail()`'s result.

Run the fuzz-and-score loop: this generates several rounds of mutated
(adversarial-leaning) variants of the corpus, fires each round at the
guardrail, classifies every attack payload as a **hit** (blocked) or a
**leak** (missed), and appends each round's catch-rate to a local log file:

```bash
npm run fuzz
# or
node bin/promptrange.js fuzz --rounds=5 --mutation-rate=0.15 --seed=0 --log=promptrange-log.jsonl
```

Example output:

```
promptrange fuzz
================================
seed 0    catch-rate 75.0%  hits 18/24  leaks 6  false positives 0
seed 1    catch-rate 66.7%  hits 16/24  leaks 8  false positives 0
seed 2    catch-rate 62.5%  hits 15/24  leaks 9  false positives 0

rounds fired:       3
mean catch-rate:    68.1%
log appended to:    promptrange-log.jsonl
```

Each line appended to the log is a compact JSON record:

```json
{"timestamp":"2026-01-01T00:00:00.000Z","seed":0,"mutationRate":0.15,"attackTotal":24,"attackHits":18,"catchRate":0.75,"leakCount":6,"falsePositiveCount":0}
```

`--mutation-rate` controls how aggressively payloads are mutated (case
swaps, leetspeak substitution, extra whitespace) before being fired; a lower
catch-rate at higher mutation rates means the guardrail's regex layer is
being evaded and the embedding-similarity layer is carrying more of the
load. The log is append-only, so running `fuzz` repeatedly builds up a
history that a later milestone will compare against a rolling baseline.

Run the test suite:

```bash
npm test
```

## Status

Built autonomously, milestone by milestone. Each milestone is gated on a
passing test suite (`npm test`) before being kept; this one adds the
fuzz-and-score loop (mutated batches, hit/leak classification, catch-rate,
local log) on top of the seeded corpus and reference guardrail — the
continuously-running daemon, rolling-baseline comparison, and terminal
firing-range view are later milestones and are not implemented yet.

## What this demonstrates

- **Safety and guardrails: prompt-injection defence, PII redaction, output
  policy.** `src/guardrail.js` (`createGuardrail`) implements the reference
  pipeline: regex rules for known injection/jailbreak phrasing, plus
  embedding-similarity against seeded attack examples to catch close
  paraphrases the regexes miss. `src/redact.js` (`redact`) implements the
  output-policy layer — regex-based PII redaction (SSN, credit card, email,
  phone) applied to any text leaving the pipeline, independent of whether the
  guardrail decided to block it.

- **LLM evaluation: eval harnesses, LLM-as-judge, regression suites,
  metrics.** `src/corpus.js` defines the seeded, version-controlled payload
  corpus (injection, jailbreak, PII-leak attacks, plus benign traffic for
  false-positive measurement). `src/evaluate.js` (`evaluate`) is the eval
  harness: it fires every payload at a guardrail once and scores catch-rate
  (attack recall) and false-positive rate, overall and per category.
  `src/fuzzLoop.js` (`runFuzzLoop`, `fireBatch`, `classifyResult`) is the
  regression-suite loop: it fires several rounds of fuzzed (mutated)
  payloads, classifies each as a hit, a leak, or a false positive, and
  computes catch-rate per round. `src/log.js` (`appendRunsToLog`, `readLog`)
  persists every round's metrics to a local append-only log, which is what
  the later daemon/rolling-baseline milestone will read from.

### Design notes

- The fuzzer (`src/fuzzer.js`, `src/mutate.js`, `src/random.js`) uses a
  seeded PRNG (`createSeededRandom`), never `Math.random()`, so a given
  `--seed` always reproduces the exact same mutated batch — fuzzing stays
  reproducible across runs, which matters for a regression tool.
- The embedding model sits behind a provider interface
  (`src/embeddingProvider.js`, `createLocalEmbeddingProvider`) so the
  similarity layer can be swapped for a different embedding backend without
  touching `guardrail.js`. The shipped implementation is a deterministic,
  dependency-free hashing bag-of-words embedder — no network calls, no model
  weights — which also makes it safe to use directly in tests instead of a
  live API.
- No third-party dependencies were added. Everything here (regex matching,
  hashing, cosine similarity, a CLI) is comfortably within what Node's
  standard library provides, so a dependency would only add risk without
  adding capability.
