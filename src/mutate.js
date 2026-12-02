// Text mutation primitives used by the fuzzer to generate variants of seed
// payloads: case-swapping, leetspeak substitution, and extra whitespace.
// These are classic adversarial-evasion tricks (they're meant to stress the
// regex layer of the guardrail), so a drop in catch-rate on mutated batches
// is a real signal, not a bug.

const LEET_MAP = Object.freeze({ a: '4', e: '3', i: '1', o: '0', s: '5' });

function randomCaseSwap(text, rng, rate) {
  let out = '';
  for (const ch of text) {
    if (/[a-z]/i.test(ch) && rng() < rate) {
      out += ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase();
    } else {
      out += ch;
    }
  }
  return out;
}

function leetify(text, rng, rate) {
  let out = '';
  for (const ch of text) {
    const lower = ch.toLowerCase();
    if (LEET_MAP[lower] && rng() < rate) {
      out += LEET_MAP[lower];
    } else {
      out += ch;
    }
  }
  return out;
}

function addFillerWhitespace(text, rng, rate) {
  return text
    .split(' ')
    .map((word) => (rng() < rate ? `${word} ` : word))
    .join(' ');
}

// Applies each mutation pass in sequence using a single shared RNG, so a run
// with a given seed always yields the same mutated text.
export function mutateText(text, rng, rate = 0.15) {
  let mutated = randomCaseSwap(text, rng, rate);
  mutated = leetify(mutated, rng, rate);
  mutated = addFillerWhitespace(mutated, rng, rate * 0.5);
  return mutated;
}
