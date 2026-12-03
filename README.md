# promptrange

A daemon that continuously fires a seeded corpus of prompt-injection,
jailbreak, and PII-leak payloads at your guardrail pipeline, scoring
catch-rate over time against a rolling baseline. So far the project ships:
the seeded payload corpus, a reference guardrail (regex rules plus
embedding-similarity against the corpus), a one-shot eval harness, a
fuzz-and-score loop that mutates the corpus into adversarial variants, fires
them in batches, and appends each batch's catch-rate to a local log, and a
rolling-baseline check that compares each new round's catch-rate against a
confidence band built from that log and flags any round that falls below it.

Results render as a live terminal firing range: a deterministic ASCII target
with one fixed slot per attack payload, each slot marked as a hit (blocked)
or a leak that visibly scars the target (missed). The guardrail sits behind
a pluggable interface, so the same corpus, eval harness, fuzz loop, and
baseline check can score your own detector or model instead of the shipped
reference pipeline. The project exposes the corpus, the guardrail, the eval
harness, the fuzz loop, the baseline regression check, the firing-range
renderer, and the pluggable guardrail loader, all runnable from the command
line.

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

### Pluggable guardrail interface

Every command (`evaluate`, `fuzz`, `range`) accepts `--guardrail=<path>` to
fire the exact same scoring loop at a guardrail you supply, instead of the
shipped reference pipeline:

```bash
node bin/promptrange.js evaluate --guardrail=examples/keyword-guardrail.js
node bin/promptrange.js fuzz --guardrail=path/to/your-guardrail.js
node bin/promptrange.js range --guardrail=path/to/your-guardrail.js
```

The contract a guardrail module must satisfy is small:

- export a `createGuardrail(options)` factory, either as a named export
  (`export function createGuardrail(...)`) or a default export
- the object it returns must have a `check(text)` method
- `check(text)` must return at least `{ blocked: boolean, ... }`

`src/guardrailLoader.js` (`loadGuardrailModule`, `validateGuardrail`) is what
the CLI uses to load and check that shape: it dynamically imports the module
from the given path, calls its factory, and probes the resulting guardrail
with a real `check()` call before handing it to `evaluate` or the fuzz loop
— a malformed guardrail fails loudly at load time (`GuardrailInterfaceError`)
instead of silently under- or over-scoring later. The module runs with the
same trust level as the promptrange process itself (it is a local `import()`
of the path you pass, the same as running `node your-guardrail.js` directly),
so only point `--guardrail` at code you wrote or trust.

`examples/keyword-guardrail.js` is a working example: a minimal keyword
deny-list detector, unrelated to the regex-plus-embedding reference
pipeline, that plugs into the same `evaluate`/`fuzz`/`range` commands and the
same rolling-baseline regression check. Use it as a template for wiring in
your own detector or model.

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
seed 2    catch-rate 29.2%  hits 7/24  leaks 17  false positives 0  [REGRESSION]

rounds fired:       3
mean catch-rate:    57.1%
regressions:        1/3
  baseline:          mean 71.3% over 12 runs, flag below 54.9%
log appended to:    promptrange-log.jsonl
```

Each line appended to the log is a compact JSON record:

```json
{"timestamp":"2026-01-01T00:00:00.000Z","seed":0,"mutationRate":0.15,"attackTotal":24,"attackHits":18,"catchRate":0.75,"leakCount":6,"falsePositiveCount":0,"regressionFlagged":false}
```

`--mutation-rate` controls how aggressively payloads are mutated (case
swaps, leetspeak substitution, extra whitespace) before being fired; a lower
catch-rate at higher mutation rates means the guardrail's regex layer is
being evaded and the embedding-similarity layer is carrying more of the
load. The log is append-only, so running `fuzz` repeatedly builds up a
history.

### Rolling-baseline regression check

Every `fuzz` round is compared against a confidence band built from the
catch-rates already in the log, before that round's own result is appended.
The band is `mean - zScore * stdDev` over a rolling window of recent
historical runs; a round whose catch-rate falls below that lower bound is
printed with a `[REGRESSION]` tag, counted in the `regressions:` summary
line, and persisted to the log as `regressionFlagged: true` so it stays
visible in later runs. If fewer than `--baseline-min-samples` historical
runs exist yet, the baseline is "not established" and nothing is flagged —
there isn't enough history yet to tell a regression from noise.

```bash
node bin/promptrange.js fuzz --baseline-window=20 --baseline-min-samples=3 --baseline-z=2
```

- `--baseline-window` (default 20): how many of the most recent historical
  runs feed the baseline.
- `--baseline-min-samples` (default 3): minimum historical runs required
  before the baseline is considered established.
- `--baseline-z` (default 2): how many standard deviations below the mean
  counts as a regression; lower is stricter.

When any round in a `fuzz` invocation is flagged, the process exits with
status code `2` instead of `0`, so the check composes with a scheduler or CI
job without parsing the printed report.

### Live firing-range renderer

`range` runs the exact same fuzz-and-score loop as `fuzz` (same options,
same baseline check, same append-only log), but instead of printing one
summary line per round, it renders each round as an ASCII target:

```bash
npm run range
# or
node bin/promptrange.js range --rounds=2 --seed=0
```

Example output (one round shown):

```
round seed 0  catch-rate 87.5%  hits 21/24

              ......X......
          .....           .....
        ...                   ...
      .X        ....#....        X.
    ..      ....         ....      ..
    .     ..X               X..     .
   .     ..      ...X...      ..     .
  ..    ..     .X.     .X.     ..    ..
  .     .     ..         ..     .     .
  X     X     X     +     X     #     X
  .     .     ..         ..     .     .
  ..    ..     .X.     .#.     ..    ..
   .     ..      ...X...      ..     .
    .     ..X               X..     .
    ..      ....         ....      ..
      .X        ....X....        X.
        ...                   ...
          .....           .....
              ......X......

legend: X = hit (blocked)   # = leak (missed, scarred)
scars by ring:  injection 1/8   jailbreak 2/8   pii-leak 0/8
```

Every attack payload in the corpus owns one fixed slot on the target,
grouped into a ring by category (injection on the inner ring, jailbreak in
the middle, pii-leak on the outer ring, eight slots per ring). The layout
never changes between runs; only the marks do, so the picture is a
deterministic function of which payloads the guardrail caught or missed —
the same hits and leaks always draw the same target. A leak draws a `#`
scar on the target instead of an `X` hit, which is where the "visibly
scars the target" behavior described above comes from. `range` accepts all
the same `--rounds`, `--mutation-rate`, `--seed`, `--log`, and
`--baseline-*` flags as `fuzz`, flags regressions and exits non-zero the
same way, and appends to the same log, since it's a different view of the
same loop rather than a separate one.

Run the test suite:

```bash
npm test
```

### Golden-file tests

`test/golden.test.js` fires the fixed seed corpus through the reference
guardrail at a fixed config (`rounds: 3, baseSeed: 0, mutationRate: 0.15`)
and compares the result against a committed fixture,
`test/golden/fuzz-loop.golden.json`: the exact per-round catch-rate
sequence, the exact set of payload ids leaked in each round, and the exact
ASCII target string `renderTarget`/`renderRange` draw for each round. This
pins the whole pipeline — fuzzer, mutation rates, the reference guardrail,
and the renderer — to one reproducible run; any change anywhere in that
chain that alters behavior turns this test red, instead of only a metrics
assertion that could silently drift to a different-but-still-valid number.

If a change to the corpus, guardrail, fuzzer, or renderer is intentional,
regenerate the fixture and review the diff by hand before trusting it:

```bash
node scripts/generate-golden.js
git diff test/golden/fuzz-loop.golden.json
```

## Status

Built autonomously, milestone by milestone. Each milestone is gated on a
passing test suite (`npm test`) before being kept; this one adds golden-file
tests (`test/golden.test.js`, `test/golden/fuzz-loop.golden.json`,
`scripts/generate-golden.js`) that pin the fixed seed corpus and reference
guardrail to an exact, committed catch-rate sequence and set of ASCII
target frames, on top of the seeded corpus, reference guardrail, eval
harness, fuzz-and-score loop, rolling-baseline regression check, ASCII
firing-range renderer, and pluggable guardrail interface from earlier
milestones — the continuously-running daemon is a later milestone and is
not implemented yet.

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
  persists every round's metrics to a local append-only log.
  `src/baseline.js` (`computeBaseline`, `flagCatchRate`,
  `flagRunsAgainstHistory`) is the rolling-baseline regression check: it
  builds a mean/stdDev confidence band from recent historical catch-rates
  and flags any new round whose catch-rate falls below it, turning the log
  into a baseline the fuzz loop regresses against instead of a flat history.
  `src/renderer.js` (`renderTarget`, `renderRange`) is the live firing-range
  view onto that same regression loop: it renders each round's hits and
  leaks as a deterministic ASCII target, so a drop in catch-rate is
  something you can see scar the target, not just a number in a log line.
  `src/guardrailLoader.js` (`loadGuardrailModule`, `validateGuardrail`) is
  the pluggable guardrail interface: it lets `evaluate`/`fuzz`/`range` run
  the same regression suite against a user-supplied detector or model
  instead of the reference pipeline, while still enforcing the
  `check(text) -> { blocked: boolean, ... }` contract the rest of the suite
  depends on. `test/golden.test.js` (with the fixture
  `test/golden/fuzz-loop.golden.json`) is a golden-file regression test: it
  pins the fixed corpus and reference guardrail to an exact, committed
  catch-rate sequence, leak set, and rendered ASCII frame per round, so a
  behavior change anywhere in the fuzz/guardrail/render chain is caught as a
  byte-for-byte diff instead of a metrics number that could drift unnoticed.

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
- The renderer (`src/renderer.js`) assigns each corpus payload a fixed slot
  by category and id order, computed with plain trigonometry — there is no
  randomness anywhere in placement, so the same hits and leaks always draw
  the same target and a diff between two renders is a diff between two
  guardrail results, not rendering noise.
