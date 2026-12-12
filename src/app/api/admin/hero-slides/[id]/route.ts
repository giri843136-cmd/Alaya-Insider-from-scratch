/**
 * Admin-namespaced twin (owner brand-bug step 2, 2026-09-21): admin surfaces
 * read AND write via /api/admin/* only. Re-exports the canonical handlers
 * verbatim — one implementation, two gated entry points (owner decision #2
 * convention). The public route keeps its own gating unchanged.
 */
export { GET } from '../../../hero-slides/[id]/route';
export { PUT } from '../../../hero-slides/[id]/route';
export { DELETE } from '../../../hero-slides/[id]/route';
