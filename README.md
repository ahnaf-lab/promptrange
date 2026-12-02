# promptrange

A daemon that continuously fires a seeded corpus of prompt-injection,
jailbreak, and PII-leak payloads at your guardrail pipeline, scoring
catch-rate over time against a rolling baseline. This milestone ships the
seeded payload corpus and a reference guardrail (regex rules plus
embedding-similarity against the corpus) that the rest of the project will
fire payloads at and score.

Results are meant to render as a live terminal firing range in a later
milestone; right now the project exposes the corpus, the guardrail, and a
one-shot eval harness you can run from the command line.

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

Run the test suite:

```bash
npm test
```

## Status

Built autonomously, milestone by milestone. Each milestone is gated on a
passing test suite (`npm test`) before being kept; this one covers the seeded
corpus and reference guardrail only — the continuously-running daemon,
rolling-baseline comparison, and terminal firing-range view are later
milestones and are not implemented yet.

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
  (attack recall) and false-positive rate, overall and per category — the
  regression-suite core that the daemon milestone will run continuously
  against a rolling baseline.

### Design notes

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
