/**
 * Admin-namespaced brand [id] twin (owner brand-bug step 2, 2026-09-21):
 * /admin/brands edits and deletes through /api/admin/* per owner decision #2.
 * Re-exports the canonical handlers verbatim — one implementation, two gated
 * entry points. The public route keeps its own getAuthUser gating unchanged.
 */
export { GET, PUT, DELETE } from '../../../brands/[id]/route';
