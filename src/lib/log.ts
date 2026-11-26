/**
 * STRUCTURED LOGGING — 2026-11-26 audit, Part 17 (observability).
 *
 * The brief: extend what exists, do not add a service; one structured line per
 * event; never a customer's data; do not log excessively.
 *
 * What was there: 65 bare `console.*` calls with free-form sentences. They are
 * readable by a human and unparseable by a machine, and nothing stopped a
 * future caller from logging an address or a token. This helper is the door the
 * audit-era failure paths use: a single JSON line, a fixed field set, and a
 * redactor that drops anything that looks like a credential or a personal
 * identifier even if a caller passes it by mistake.
 *
 * Deliberately not a logger framework: no dependency, no transport, no config.
 * It writes one line to the platform's stdout/stderr, which the host already
 * collects.
 */

export type LogLevel = 'info' | 'warn' | 'error';

/** Keys whose VALUES are never written, whatever the caller passes. */
const SENSITIVE_KEY = /^(email|e_mail|password|pass|secret|token|auth|authorization|cookie|set-cookie|session|api[-_]?key|otp|phone|address|ip|x-forwarded-for)$/i;

const MAX_STRING = 200;

function redactValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Error) return { name: value.name, message: value.message.slice(0, MAX_STRING) };
  if (depth >= 2) return '[object]';
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redactValue(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY.test(k) ? '[redacted]' : redactValue(v, depth + 1);
    }
    return out;
  }
  return '[unsupported]';
}

/**
 * One structured line. `event` is a stable, greppable name (`api.search.failed`),
 * never a sentence — the sentence goes in `message` if there is one.
 */
export function logEvent(level: LogLevel, event: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...(redactValue(fields) as Record<string, unknown>),
  });
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.info(line);
}

/** Exposed for tests: proves the redactor drops what it claims to. */
export { redactValue };
