/**
 * Recognise only the unique-email race that can occur when two visitors submit
 * the same address at the same time. Other database failures must not be
 * reported as a successful subscription.
 */
export function isDuplicateNewsletterEmailError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const metadata = error as Record<string, unknown>;
  const code = typeof metadata.code === 'string' ? metadata.code : '';
  const constraint = typeof metadata.constraint === 'string' ? metadata.constraint.toLowerCase() : '';
  const detail = typeof metadata.message === 'string'
    ? metadata.message.toLowerCase()
    : error instanceof Error ? error.message.toLowerCase() : '';
  const uniqueViolation = code === 'SQLITE_CONSTRAINT_UNIQUE' || code === '23505';
  return (
    (uniqueViolation && (
      constraint.includes('newsletter_subscribers_email') ||
      detail.includes('newsletter_subscribers.email') ||
      detail.includes('key (email)=')
    )) ||
    detail.includes('unique constraint failed: newsletter_subscribers.email')
  );
}
