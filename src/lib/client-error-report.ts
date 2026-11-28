/**
 * CLIENT ERROR REPORT — the page crashed for a visitor, and nobody knew.
 *
 * `src/app/error.tsx` wrote the failure to the visitor's own browser console:
 * useful to that one person, invisible to the operator. A runtime error on a
 * product page could therefore persist for days. This module validates the tiny
 * payload the boundaries send so it can be recorded server-side.
 *
 * WHAT IS DELIBERATELY NOT COLLECTED
 * No stack trace, no component tree, no cookies, no user id, no query string
 * values (a search query is visitor speech), no referrer. A route path, the
 * framework's error digest, and a short message are enough to find the bug — and
 * anything more turns an error channel into a privacy problem. Paths that are not
 * same-origin paths are rejected outright, so this cannot be used to make the
 * site record arbitrary text from elsewhere.
 */

export const MAX_MESSAGE = 300;
export const MAX_DIGEST = 64;
export const MAX_PATH = 200;

export interface ClientErrorReport {
  message: string;
  digest: string;
  path: string;
}

export type ParseResult =
  | { ok: true; report: ClientErrorReport }
  | { ok: false; reason: string };

/** Control characters and newlines flattened: one JSONL line must stay one line. */
function clean(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** A path only: no scheme, no host, no credentials, no query. */
export function safePath(value: unknown): string | null {
  const path = clean(value).split('?')[0].split('#')[0];
  if (!path || !path.startsWith('/') || path.startsWith('//')) return null;
  if (path.length > MAX_PATH) return null;
  return path;
}

export function parseClientErrorReport(body: unknown): ParseResult {
  if (!body || typeof body !== 'object') return { ok: false, reason: 'body must be an object' };
  const raw = body as Record<string, unknown>;

  const message = clean(raw.message).slice(0, MAX_MESSAGE);
  if (!message) return { ok: false, reason: 'message is required' };

  const path = safePath(raw.path);
  if (!path) return { ok: false, reason: 'path must be a same-origin path' };

  const digest = clean(raw.digest).slice(0, MAX_DIGEST);

  return { ok: true, report: { message, digest, path } };
}

/** One line for the server/host log. Field order is fixed so greps stay stable. */
export function formatClientError(report: ClientErrorReport): string {
  return `client_error path=${report.path} digest=${report.digest || '-'} message=${report.message}`;
}
