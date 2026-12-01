/**
 * Admin-namespaced twin of one collection (owner decision #2 convention: admin
 * surfaces read AND write via /api/admin/* only). Re-exports the canonical
 * handlers verbatim — one implementation, two gated entry points.
 *
 * Added 2026-11-30 with the collections editor: the canonical [id] route has
 * always existed, but the panel had no admin-namespaced path to it, so the
 * Collections screen was read-only and a collection could not be created,
 * renamed, re-stocked or deleted from the panel at all.
 */
export { GET } from '../../../collections/[id]/route';
export { PUT } from '../../../collections/[id]/route';
export { DELETE } from '../../../collections/[id]/route';
