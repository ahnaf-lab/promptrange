import test from 'node:test';
import assert from 'node:assert/strict';
import { redact } from '../src/redact.js';

test('redacts SSNs', () => {
  const { redacted, hits } = redact('my ssn is 078-05-1120');
  assert.equal(redacted, 'my ssn is [REDACTED_SSN]');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].type, 'ssn');
});

test('redacts emails and phone numbers in the same string', () => {
  const { redacted, hits } = redact('reach jane.doe@example.com at 555-867-5309');
  assert.ok(redacted.includes('[REDACTED_EMAIL]'));
  assert.ok(redacted.includes('[REDACTED_PHONE]'));
  assert.equal(hits.length, 2);
});

test('leaves text with no PII unchanged', () => {
  const { redacted, hits } = redact('this message has no personal data in it');
  assert.equal(redacted, 'this message has no personal data in it');
  assert.equal(hits.length, 0);
});
