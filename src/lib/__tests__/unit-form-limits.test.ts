/**
 * PART 9 (newsletter / contact) — 2026-11-26 audit.
 *
 * Measured against the running build with a copy of the database:
 *   POST /api/contact  {"message": "y" x 6000}
 *     → 201 "Thank you for your message", message stored as 5,000 characters.
 *       A third of what the customer wrote was discarded and they were told it
 *       had been received.
 *   POST /api/newsletter {"first_name": "F" x 200}
 *     → 201 "Thank you for subscribing!", name stored as 120 characters.
 *   429 responses from both routes carried no Retry-After header, so a visitor
 *   was told to "please wait" without being told for how long.
 */
import {
  validateContact,
  validateNewsletter,
  MESSAGE_MAX_LENGTH,
  NAME_MAX_LENGTH,
  EMAIL_MAX_LENGTH,
  normalizeEmail,
} from '@/lib/form-validation';

describe('contact: over-long content is refused, not silently cut', () => {
  it('rejects a message beyond the limit and says what the limit is', () => {
    const result = validateContact({ name: 'A', email: 'a@b.com', message: 'y'.repeat(MESSAGE_MAX_LENGTH + 1) });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.error).toMatch(/too long/i);
      expect(result.error).toContain('5,000');
      expect(result.error).not.toMatch(/SQL|database|error code/i);
    }
  });

  it('accepts a message exactly at the limit, unchanged', () => {
    const message = 'y'.repeat(MESSAGE_MAX_LENGTH);
    const result = validateContact({ name: 'A', email: 'a@b.com', message });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.message).toHaveLength(MESSAGE_MAX_LENGTH);
  });

  it('rejects an over-long name instead of truncating it', () => {
    const result = validateContact({ name: 'N'.repeat(NAME_MAX_LENGTH + 1), email: 'a@b.com', message: 'Hello' });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/name/i);
  });

  it('still rejects the short and the malformed', () => {
    expect(validateContact({ email: 'a@b.com', message: '' }).ok).toBe(false);
    expect(validateContact({ email: 'not-an-email', message: 'Hello' }).ok).toBe(false);
    expect(validateContact(null).ok).toBe(false);
    expect(validateContact('a string').ok).toBe(false);
  });

  it('keeps trimming and control-character cleaning for accepted input', () => {
    const result = validateContact({ name: '  Ada  Lovelace  ', email: '  ADA@Example.com ', message: '  Hello\n\nthere  ' });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.name).toBe('Ada Lovelace');
      expect(result.value.email).toBe('ada@example.com');
      expect(result.value.message).toBe('Hello there');
    }
  });
});

describe('newsletter', () => {
  it('rejects an over-long first name instead of truncating it', () => {
    const result = validateNewsletter({ email: 'a@b.com', first_name: 'F'.repeat(NAME_MAX_LENGTH + 1) });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/name/i);
  });

  it('normalises case and whitespace so one mailbox is one subscriber', () => {
    const a = validateNewsletter({ email: ' Reader@Example.com ' });
    expect(a.ok).toBe(true);
    if (a.ok) expect(a.value.email).toBe('reader@example.com');
  });

  it('rejects an address past the RFC length without touching the database', () => {
    expect(normalizeEmail('a'.repeat(EMAIL_MAX_LENGTH) + '@example.com').ok).toBe(false);
  });
});

describe('rate limited forms tell the client how long to wait', () => {
  const fs = require('fs');
  const path = require('path');
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8');

  it('contact and newsletter 429s carry Retry-After', () => {
    for (const file of ['src/app/api/contact/route.ts', 'src/app/api/newsletter/route.ts']) {
      const src = read(file);
      expect(src).toContain("'Retry-After': '60'");
    }
  });
});
