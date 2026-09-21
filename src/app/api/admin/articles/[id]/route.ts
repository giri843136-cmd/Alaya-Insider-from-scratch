/**
 * Admin-namespaced twin (owner brand-bug step 2, 2026-09-21): admin surfaces
 * read AND write via /api/admin/* only. Re-exports the canonical handlers
 * verbatim — one implementation, two gated entry points (owner decision #2
 * convention). The public route keeps its own gating unchanged.
 */
export { GET } from '../../../articles/[id]/route';
export { PUT } from '../../../articles/[id]/route';
export { DELETE } from '../../../articles/[id]/route';
