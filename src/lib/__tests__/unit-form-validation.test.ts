/**
 * PUBLIC FORM VALIDATION — unit guard.
 *
 * Every case below was measured against a running build during the 2026-11-19
 * audit; the "before" column is what the site actually did.
 *
 *   "  Reader@Example.com  "  → before: 400 (good address rejected);
 *                               after: accepted, stored lower-case/trimmed.
 *   "not-an-email"            → before: contact form answered 201;
 *                               after: 400 with a friendly sentence.
 *   body `{`                  → before: 500 (throw inside req.json());
 *                               after: 400 "We could not read that request".
 */
import {
  normalizeEmail,
  cleanText,
  validateNewsletter,
  validateContact,
  readJsonBody,
  MESSAGE_MAX_LENGTH,
} from '@/lib/form-validation';

describe('normalizeEmail', () => {
  it('trims the spaces a phone keyboard adds', () => {
    const r = normalizeEmail('  Reader@Example.com  ');
    expect(r.ok).toBe(true);
    expect(r.value).toBe('reader@example.com');
  });

  it('lower-cases so one mailbox is one subscriber', () => {
    expect(normalizeEmail('READER@EXAMPLE.COM').value).toBe('reader@example.com');
  });

  it('accepts plus-addressing and subdomains', () => {
    expect(normalizeEmail('a.b+tag@mail.example.co.in').ok).toBe(true);
  });

  it.each([
    'not-an-email',
    'two@@example.com',
    'no@domain',
    'no-at-sign.com',
    '@example.com',
    'a@.com',
    'a@example.',
    'has space@example.com',
    '',
    '   ',
  ])('rejects %p with a friendly sentence', (bad) => {
    const r = normalizeEmail(bad);
    expect(r.ok).toBe(false);
    expect(typeof r.error).toBe('string');
    expect(r.error).not.toMatch(/regex|undefined|null|TypeError/);
  });

  it('rejects non-strings without throwing', () => {
    expect(normalizeEmail(undefined).ok).toBe(false);
    expect(normalizeEmail(null).ok).toBe(false);
    expect(normalizeEmail({ email: 'x@y.com' }).ok).toBe(false);
  });

  it('rejects absurd lengths instead of storing them', () => {
    expect(normalizeEmail(`${'a'.repeat(300)}@example.com`).ok).toBe(false);
  });
});

describe('cleanText', () => {
  it('strips control characters and collapses whitespace', () => {
    expect(cleanText(' hi\u0000\nthere  friend ', 100)).toBe('hi there friend');
  });

  it('caps the length', () => {
    expect(cleanText('x'.repeat(1000), 20)).toHaveLength(20);
  });

  it('is empty-safe for non-strings', () => {
    expect(cleanText(undefined, 10)).toBe('');
    expect(cleanText(42, 10)).toBe('');
  });
});

describe('validateNewsletter', () => {
  it('accepts a good address and normalizes the rest', () => {
    const r = validateNewsletter({ email: '  Reader@Example.com ', first_name: '  Alex ', source: 'homepage' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.email).toBe('reader@example.com');
      expect(r.value.firstName).toBe('Alex');
      expect(r.value.source).toBe('homepage');
    }
  });

  it('defaults an absent source', () => {
    const r = validateNewsletter({ email: 'a@b.co' });
    expect(r.ok && r.value.source).toBe('website');
  });

  it('rejects a bad address with 400 semantics', () => {
    const r = validateNewsletter({ email: 'nope' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(400);
      expect(r.error).toBe('Please enter a valid email address');
    }
  });

  it('rejects a non-object body', () => {
    expect(validateNewsletter(null).ok).toBe(false);
    expect(validateNewsletter('email=a@b.co').ok).toBe(false);
  });
});

describe('validateContact', () => {
  it('accepts a complete submission', () => {
    const r = validateContact({ name: 'Sam', email: 'sam@example.com', reason: 'Order', message: 'Hello there' });
    expect(r.ok).toBe(true);
  });

  it('rejects an invalid email — the measured 201 defect', () => {
    const r = validateContact({ email: 'not-an-email', message: 'hi' });
    expect(r.ok).toBe(false);
  });

  it('rejects an empty message', () => {
    const r = validateContact({ email: 'sam@example.com', message: '   ' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe('Please tell us how we can help');
  });

  /**
   * REPLACED 2026-11-26 by the Part 9 audit. The old expectation here —
   * ok:true with the message silently sliced to MESSAGE_MAX_LENGTH — pinned the
   * defect rather than the contract: a 9,000-character message was accepted,
   * cut to 5,000 and answered with "Thank you for your message", so the sender
   * never learned that most of what they wrote was discarded. The contract is
   * now refuse-and-say-so; the cap itself is unchanged.
   */
  it('refuses a very long message and states the limit instead of truncating it', () => {
    const r = validateContact({ email: 'sam@example.com', message: 'x'.repeat(9000) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(400);
      expect(r.error).toMatch(/too long/i);
      expect(r.error).toContain('5,000');
    }
  });

  it('still stores a message exactly at the cap, whole', () => {
    const r = validateContact({ email: 'sam@example.com', message: 'x'.repeat(MESSAGE_MAX_LENGTH) });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.message.length).toBe(MESSAGE_MAX_LENGTH);
  });
});

describe('readJsonBody', () => {
  it('turns a malformed body into a result, never an exception', async () => {
    const fakeReq = {
      json: async () => {
        throw new SyntaxError('Unexpected end of JSON input');
      },
    };
    await expect(readJsonBody(fakeReq)).resolves.toEqual({ ok: false });
  });

  it('passes a valid body through', async () => {
    const fakeReq = { json: async () => ({ email: 'a@b.co' }) };
    await expect(readJsonBody(fakeReq)).resolves.toEqual({ ok: true, body: { email: 'a@b.co' } });
  });
});
