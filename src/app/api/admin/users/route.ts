/**
 * Admin-namespaced users twin (DECISION 3, recorded 2026-09-21): the users
 * admin surface reads and writes via /api/admin/* only. Re-exports the
 * canonical handlers verbatim (owner decision #2 convention). The public
 * /api/users route keeps its own getAuthUser gating and safe column list;
 * no admin page consumes it any more (enforced by the namespace guard).
 */
export { GET, POST } from '../../users/route';
