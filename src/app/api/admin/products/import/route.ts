/**
 * Admin-namespaced import entry point (owner decision #2, 2026-09-20).
 *
 * Admin pages call /api/admin/* only. This route re-exports the canonical
 * POST handler from /api/products/import verbatim — one implementation, two
 * gated entry points. The public route stays auth-gated and unchanged.
 *
 * NOTE: /api/admin/* is additionally 401-stubbed by middleware for anonymous
 * requests, so this entry point is gated at two layers (matcher + getAuthUser).
 */
export { POST } from '../../../products/import/route';
