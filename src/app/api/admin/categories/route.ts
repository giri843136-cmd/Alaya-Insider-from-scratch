/**
 * Admin-namespaced categories twin (owner brand-bug step 2, 2026-09-21):
 * admin surfaces call /api/admin/* only. Re-exports the canonical handlers
 * verbatim (owner decision #2 convention); the public route keeps its own
 * gating and the ?admin=true semantics unchanged.
 */
export { GET, POST } from '../../categories/route';
