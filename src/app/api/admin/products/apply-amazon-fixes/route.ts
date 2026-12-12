/**
 * Admin-namespaced apply-amazon-fixes entry point (owner decision #2, 2026-09-20).
 *
 * Re-exports the canonical POST handler from /api/products/apply-amazon-fixes
 * verbatim — one implementation, two gated entry points. The public route stays
 * auth-gated and unchanged; see the import route for the layering note.
 */
export { POST } from '../../../products/apply-amazon-fixes/route';
