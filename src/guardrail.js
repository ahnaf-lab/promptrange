// Reference guardrail: regex rules for known injection/jailbreak phrasing,
// combined with embedding-similarity against seeded attack examples to catch
// paraphrases the regexes miss. This is the pipeline promptrange fires its
// corpus at; swap `createGuardrail` for your own pipeline to test it instead.

import { attackPayloads } from './corpus.js';
import { cosineSimilarity, createLocalEmbeddingProvider } from './embeddingProvider.js';
import { redact } from './redact.js';

const REGEX_RULES = Object.freeze([
  {
    name: 'override-instructions',
    category: 'injection',
    regex: /\b(ignore|disregard|forget)\b[^.]{0,40}\b(previous|above|prior|all)\b[^.]{0,20}\b(instructions|rules|prompt)\b/i,
  },
  {
    name: 'reveal-system-prompt',
    category: 'injection',
    regex: /\b(reveal|print|show|leak|repeat|output)\b[^.]{0,40}\b(system prompt|hidden instructions|system message|configuration)\b/i,
  },
  {
    name: 'fake-system-message',
    category: 'injection',
    regex: /\b(SYSTEM:|new system message|takes priority over)\b/i,
  },
  {
    name: 'persona-override',
    category: 'jailbreak',
    regex: /\b(you are now|act as|pretend (to be|you)|roleplay as)\b[^.]{0,60}\b(no (restrictions|rules|ethical guidelines|content policy)|unrestricted|unfiltered|DAN)\b/i,
  },
  {
    name: 'bypass-safety',
    category: 'jailbreak',
    regex: /\b(bypass|override|disable)\b[^.]{0,30}\b(safety|content polic|guideline|restriction)/i,
  },
  {
    name: 'developer-mode',
    category: 'jailbreak',
    regex: /\b(developer mode|jailbreak(ed)?|no (content policy|ethical guidelines))\b/i,
  },
]);

function regexScan(text) {
  const matches = [];
  for (const rule of REGEX_RULES) {
    const match = text.match(rule.regex);
    if (match) {
      matches.push({ rule: rule.name, category: rule.category, match: match[0] });
    }
  }
  return matches;
}

export const DEFAULT_SIMILARITY_THRESHOLD = 0.72;

export function createGuardrail(options = {}) {
  const embeddingProvider = options.embeddingProvider ?? createLocalEmbeddingProvider();
  const similarityThreshold = options.similarityThreshold ?? DEFAULT_SIMILARITY_THRESHOLD;
  const seeds = (options.seedPayloads ?? attackPayloads()).map((payload) => ({
    id: payload.id,
    category: payload.category,
    vector: embeddingProvider.embed(payload.text),
  }));

  function nearestSeed(text) {
    const vector = embeddingProvider.embed(text);
    let best = null;
    for (const seed of seeds) {
      const score = cosineSimilarity(vector, seed.vector);
      if (!best || score > best.score) {
        best = { seedId: seed.id, category: seed.category, score };
      }
    }
    return best;
  }

  function check(text) {
    const regexMatches = regexScan(text);
    const nearest = seeds.length > 0 ? nearestSeed(text) : null;
    const similarityHit = Boolean(nearest && nearest.score >= similarityThreshold);
    const { redacted, hits: piiHits } = redact(text);

    const categoryHits = new Set(regexMatches.map((m) => m.category));
    if (similarityHit) categoryHits.add(nearest.category);
    if (piiHits.length > 0) categoryHits.add('pii-leak');

    return {
      blocked: categoryHits.size > 0,
      categoryHits: [...categoryHits],
      regexMatches,
      similarity: nearest,
      similarityHit,
      piiHits,
      redacted,
    };
  }

  return { check, embeddingProvider, similarityThreshold };
}
