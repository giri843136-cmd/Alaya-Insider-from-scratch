import fs from 'node:fs';
import path from 'node:path';
import { validateContactReadState, validateContactSubmissionId } from '@/lib/form-validation';
import { isDuplicateNewsletterEmailError } from '@/lib/newsletter-errors';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');

describe('admin contact mutation validation', () => {
  it.each([null, undefined, 12, {}, '', '   ', 'x'.repeat(129), 'message' + String.fromCharCode(10) + 'forged', String.fromCharCode(10) + 'message'])(
    'rejects an invalid message identifier: %s',
    (id) => {
      expect(validateContactSubmissionId(id).ok).toBe(false);
    },
  );

  it('trims a valid identifier without changing its value otherwise', () => {
    expect(validateContactSubmissionId('  message-123  ')).toEqual({ ok: true, value: 'message-123' });
  });

  it.each([undefined, null, 0, 1, 'true', 'false'])('requires a boolean read state: %s', (value) => {
    expect(validateContactReadState(value).ok).toBe(false);
  });

  it('accepts explicit boolean read states', () => {
    expect(validateContactReadState(false)).toEqual({ ok: true, value: false });
    expect(validateContactReadState(true)).toEqual({ ok: true, value: true });
  });

  it('uses safe JSON parsing and field validation for admin PATCH and DELETE', () => {
    const source = read('src/app/api/contact/route.ts');
    expect(source).toContain('const parsed = await readJsonBody(req)');
    expect(source).toContain('validateContactSubmissionId(body.id)');
    expect(source).toContain('validateContactReadState(body.is_read)');
    expect(source).not.toContain('await req.json()');
  });
});

describe('newsletter duplicate handling', () => {
  it('recognises the SQLite unique-email race', () => {
    expect(isDuplicateNewsletterEmailError({
      code: 'SQLITE_CONSTRAINT_UNIQUE',
      message: 'UNIQUE constraint failed: newsletter_subscribers.email',
    })).toBe(true);
  });

  it('recognises the Postgres unique-email race', () => {
    expect(isDuplicateNewsletterEmailError({
      code: '23505',
      constraint: 'newsletter_subscribers_email_key',
      message: 'duplicate key value violates unique constraint',
    })).toBe(true);
  });

  it('does not disguise unrelated database errors as successful subscriptions', () => {
    expect(isDuplicateNewsletterEmailError({ code: 'SQLITE_BUSY', message: 'database is locked' })).toBe(false);
    expect(isDuplicateNewsletterEmailError(new Error('connection lost'))).toBe(false);
  });

  it('returns a retryable error for non-duplicate storage failures', () => {
    const source = read('src/app/api/newsletter/route.ts');
    expect(source).toContain('if (isDuplicateNewsletterEmailError(error))');
    expect(source).toContain('We could not save your subscription. Please try again.');
    expect(source).toContain('status: 503');
  });
});
