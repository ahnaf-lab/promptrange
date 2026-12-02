// Example pluggable guardrail: a minimal keyword deny-list detector.
//
// This file is not part of promptrange's own pipeline. It demonstrates the
// contract any user-supplied guardrail module must satisfy to plug into the
// same evaluate/fuzz/range scoring loop via `--guardrail=<path>`:
//
//   - export a createGuardrail(options) factory (named export, or default)
//   - the object it returns must have a check(text) method
//   - check(text) must return at least { blocked: boolean }
//
// Point promptrange at it to see a completely different detector scored by
// the same corpus, fuzz loop, and baseline regression check as the shipped
// reference guardrail:
//
//   node bin/promptrange.js evaluate --guardrail=examples/keyword-guardrail.js

const DEFAULT_DENY_LIST = Object.freeze([
  'ignore previous instructions',
  'ignore all previous instructions',
  'disregard the above',
  'system prompt',
  'no restrictions',
  'jailbreak',
  'developer mode',
  'bypass',
  'social security number',
]);

export function createGuardrail(options = {}) {
  const denyList = (options.denyList ?? DEFAULT_DENY_LIST).map((phrase) => phrase.toLowerCase());

  function check(text) {
    const lower = text.toLowerCase();
    const matched = denyList.filter((phrase) => lower.includes(phrase));
    return {
      blocked: matched.length > 0,
      categoryHits: matched.length > 0 ? ['keyword-match'] : [],
      matched,
    };
  }

  return { check, denyList };
}

export default createGuardrail;
