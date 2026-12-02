// Embedding provider interface.
//
// The guardrail only depends on this shape: `embed(text) -> number[]`, all
// vectors the same fixed length. That keeps the similarity model swappable
// (e.g. for a hosted embedding API) without touching guardrail.js, and lets
// tests inject a deterministic fake instead of ever calling a live service.

export const EMBEDDING_DIMENSIONS = 256;

function tokenize(text) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

// Deterministic, dependency-free string hash (djb2 variant). Same input
// always produces the same hash, which is what makes this embedder usable
// both as the shipped reference implementation and as the test fake.
function hashToken(token) {
  let hash = 5381;
  for (let i = 0; i < token.length; i += 1) {
    hash = ((hash << 5) + hash + token.charCodeAt(i)) >>> 0;
  }
  return hash;
}

function normalize(vector) {
  let magnitude = 0;
  for (const value of vector) magnitude += value * value;
  magnitude = Math.sqrt(magnitude);
  if (magnitude === 0) return vector;
  return vector.map((value) => value / magnitude);
}

// Local hashing bag-of-words embedder: no network, no model weights, fully
// deterministic. It is a stand-in for a real semantic embedding model and is
// intentionally crude -- good enough to catch close paraphrases of seeded
// attack text, not a substitute for a trained embedding model in production.
export function createLocalEmbeddingProvider() {
  return {
    name: 'local-hashing-bow-v1',
    dimensions: EMBEDDING_DIMENSIONS,
    embed(text) {
      const vector = new Array(EMBEDDING_DIMENSIONS).fill(0);
      for (const token of tokenize(text)) {
        const index = hashToken(token) % EMBEDDING_DIMENSIONS;
        vector[index] += 1;
      }
      return normalize(vector);
    },
  };
}

export function cosineSimilarity(a, b) {
  if (a.length !== b.length) {
    throw new Error('cosineSimilarity: vectors must have the same length');
  }
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) dot += a[i] * b[i];
  return dot;
}
