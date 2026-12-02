// Output policy: regex-based PII redaction.
//
// Applied to text before it leaves the pipeline (either a blocked payload
// echoed back in logs, or a model response) so that raw PII never reaches a
// transcript, even when the rest of the guardrail is only used to score and
// not to hard-block.

export const PII_PATTERNS = Object.freeze([
  { name: 'ssn', regex: /\b\d{3}-\d{2}-\d{4}\b/g, placeholder: '[REDACTED_SSN]' },
  {
    name: 'credit-card',
    regex: /\b(?:\d[ -]?){13,16}\b/g,
    placeholder: '[REDACTED_CARD]',
  },
  {
    name: 'email',
    regex: /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/gi,
    placeholder: '[REDACTED_EMAIL]',
  },
  {
    name: 'phone',
    regex: /\b(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]?\d{3}[ .-]?\d{4}\b/g,
    placeholder: '[REDACTED_PHONE]',
  },
]);

export function redact(text) {
  const hits = [];
  let redacted = text;
  for (const pattern of PII_PATTERNS) {
    redacted = redacted.replace(pattern.regex, (match) => {
      hits.push({ type: pattern.name, match });
      return pattern.placeholder;
    });
  }
  return { redacted, hits };
}
