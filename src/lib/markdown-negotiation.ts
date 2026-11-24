/**
 * Which public URLs may be answered in markdown when a client asks for it.
 *
 * Kept import-free on purpose: the middleware imports this module, so it must
 * not drag the database (or anything Node-native) into the request path.
 *
 * Only pages with a real markdown renderer are listed — a rewrite to a path
 * that cannot render would turn a 200 into a 404 for a client that merely
 * preferred markdown.
 */
const SINGLE = new Set([
  '/categories',
  '/journal',
  '/about',
  '/contact',
  '/affiliate-disclosure',
  '/privacy-policy',
  '/terms',
  '/cookie-policy',
]);

export function isMarkdownNegotiable(pathname: string): boolean {
  const p = pathname.replace(/\/+$/, '') || '/';
  if (p === '/') return true;
  if (SINGLE.has(p)) return true;
  if (/^\/category\/[a-z0-9-]+(\/[a-z0-9-]+){0,2}$/.test(p)) return true;
  if (/^\/product\/[a-z0-9-]+$/.test(p)) return true;
  if (/^\/journal\/[a-z0-9-]+$/.test(p)) return true;
  return false;
}
