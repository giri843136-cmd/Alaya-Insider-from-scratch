/**
 * Admin-namespaced contact inbox twin (owner decision #2 convention: admin
 * surfaces call /api/admin/* only). Re-exports the canonical handlers — one
 * implementation, two gated entry points. POST deliberately stays OFF this
 * twin: the public form owns submission (and its rate limit).
 */
export { GET, PATCH, DELETE } from '../../contact/route';
