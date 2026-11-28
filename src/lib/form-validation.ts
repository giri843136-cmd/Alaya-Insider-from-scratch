/**
 * PUBLIC FORM VALIDATION — one shared, server-side door.
 *
 * MEASURED DEFECTS (2026-11-19 audit, both reproduced against a running build):
 *
 *   POST /api/newsletter  {"email":"  Reader@Example.com  "}
 *     → 400 "Please enter a valid email address". The visitor typed a perfectly
 *       good address with the spaces their keyboard added. Worse: the duplicate
 *       check compared the RAW string, so "Reader@Example.com" and
 *       "reader@example.com" became two rows in the same mailbox list.
 *
 *   POST /api/contact  {"email":"not-an-email","message":"hi"}
 *     → 201. The contact form accepted "not-an-email" — there was no format
 *       check at all — and stored whatever length of message arrived.
 *
 *   POST either route with a body of `{` (malformed JSON)
 *     → the handler threw inside `await req.json()` and Next answered 500 with
 *       an internal error page. A customer with a flaky connection saw a server
 *       error instead of "please try again".
 *
 * Everything here is pure and unit-tested. The routes map the result to a
 * friendly status + message; no database call happens until it is valid.
 */

export const EMAIL_MAX_LENGTH = 254; // RFC 5321 practical limit
export const NAME_MAX_LENGTH = 120;
export const MESSAGE_MAX_LENGTH = 5000;

export interface FieldResult<T> {
  ok: boolean;
  value?: T;
  error?: string;
}

/**
 * A deliberately pragmatic address check: one @, something either side, a dot
 * in the domain, no whitespace, sane length. It is not RFC 5322 — no consumer
 * form should pretend to be — and it never rejects an address a real mail
 * server would deliver to.
 */
export function normalizeEmail(raw: unknown): FieldResult<string> {
  if (typeof raw !== 'string') return { ok: false, error: 'Please enter your email address' };
  const email = raw.trim().toLowerCase();
  if (!email) return { ok: false, error: 'Please enter your email address' };
  if (email.length > EMAIL_MAX_LENGTH) return { ok: false, error: 'That email address is too long' };
  if (/\s/.test(email)) return { ok: false, error: 'Please enter a valid email address' };
  const parts = email.split('@');
  if (parts.length !== 2) return { ok: false, error: 'Please enter a valid email address' };
  const [local, domain] = parts;
  if (!local || local.length > 64) return { ok: false, error: 'Please enter a valid email address' };
  if (!domain || !domain.includes('.') || domain.startsWith('.') || domain.endsWith('.')) {
    return { ok: false, error: 'Please enter a valid email address' };
  }
  if (/[^a-z0-9.!#$%&'*+/=?^_`{|}~-]/.test(local)) {
    return { ok: false, error: 'Please enter a valid email address' };
  }
  if (!/^[a-z0-9.-]+$/.test(domain) || domain.includes('..')) {
    return { ok: false, error: 'Please enter a valid email address' };
  }
  return { ok: true, value: email };
}

/** Trimmed, control-character-free text with a hard length cap. */
export function cleanText(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim()
    .slice(0, max)
    .trim();
}

/**
 * Length gate BEFORE `cleanText` slices. Truncating a customer's message and
 * then answering "Thank you for your message" quietly discards what they wrote
 * — reproduced 2026-11-26 with a 6,000-character message stored as 5,000 and an
 * unqualified success response. Over-long input is now refused with the limit
 * stated, so nothing is lost without the sender knowing.
 */
function tooLong(raw: unknown, max: number): boolean {
  return typeof raw === 'string' && raw.trim().length > max;
}

export interface NewsletterInput {
  email: string;
  firstName: string;
  source: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; status: 400; error: string };

export function validateNewsletter(body: unknown): ValidationResult<NewsletterInput> {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Please enter a valid email address' };
  }
  const b = body as Record<string, unknown>;
  const email = normalizeEmail(b.email);
  if (!email.ok) return { ok: false, status: 400, error: email.error || 'Please enter a valid email address' };
  if (tooLong(b.first_name, NAME_MAX_LENGTH)) {
    return { ok: false, status: 400, error: `Please keep your name under ${NAME_MAX_LENGTH} characters` };
  }
  return {
    ok: true,
    value: {
      email: email.value as string,
      firstName: cleanText(b.first_name, NAME_MAX_LENGTH),
      source: cleanText(b.source, 40) || 'website',
    },
  };
}

export interface ContactInput {
  name: string;
  email: string;
  reason: string;
  message: string;
}

export function validateContact(body: unknown): ValidationResult<ContactInput> {
  if (!body || typeof body !== 'object') {
    return { ok: false, status: 400, error: 'Please fill in your details and try again' };
  }
  const b = body as Record<string, unknown>;
  if (tooLong(b.message, MESSAGE_MAX_LENGTH)) {
    return {
      ok: false,
      status: 400,
      error: `Your message is too long — please keep it under ${MESSAGE_MAX_LENGTH.toLocaleString('en-US')} characters`,
    };
  }
  if (tooLong(b.name, NAME_MAX_LENGTH)) {
    return { ok: false, status: 400, error: `Please keep your name under ${NAME_MAX_LENGTH} characters` };
  }
  const message = cleanText(b.message, MESSAGE_MAX_LENGTH);
  if (message.length < 2) {
    return { ok: false, status: 400, error: 'Please tell us how we can help' };
  }
  const email = normalizeEmail(b.email);
  if (!email.ok) return { ok: false, status: 400, error: email.error || 'Please enter a valid email address' };
  return {
    ok: true,
    value: {
      name: cleanText(b.name, NAME_MAX_LENGTH),
      email: email.value as string,
      reason: cleanText(b.reason, 60),
      message,
    },
  };
}

/**
 * Parse a JSON request body without throwing. A malformed body is a CLIENT
 * problem (400 with a friendly sentence), never a 500 with a stack trace.
 */
export async function readJsonBody(req: { json: () => Promise<unknown> }): Promise<
  { ok: true; body: unknown } | { ok: false }
> {
  try {
    return { ok: true, body: await req.json() };
  } catch {
    return { ok: false };
  }
}


/** Validate an admin inbox identifier without silently rewriting it. */
export function validateContactSubmissionId(raw: unknown): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return { ok: false, status: 400, error: 'A valid message ID is required' };
  }
  const hasControl = Array.from(raw).some((character) => {
    const code = character.charCodeAt(0);
    return code <= 0x1f || code === 0x7f;
  });
  const id = raw.trim();
  if (!id || id.length > 128 || hasControl) {
    return { ok: false, status: 400, error: 'A valid message ID is required' };
  }
  return { ok: true, value: id };
}

/** Only explicit booleans may change the admin inbox read state. */
export function validateContactReadState(raw: unknown): ValidationResult<boolean> {
  if (typeof raw !== 'boolean') {
    return { ok: false, status: 400, error: 'is_read must be true or false' };
  }
  return { ok: true, value: raw };
}
