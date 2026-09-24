/**
 * Unit 2.5 (owner-approved 2026-09-24) — the /admin segment's loading
 * boundary. ONE file, skeleton only, NO data fetching: a client-side
 * navigation paints this instantly instead of a blank frame while the RSC
 * payload is in flight.
 *
 * OWNER CORRECTION, HELD: admin routes are dynamic and auth-gated, so
 * `auto` prefetch stays PARTIAL even with this boundary — it carries this
 * skeleton, not the page payload. The win is PERCEIVED paint (no blank
 * frame during the RSC request), not transferred bytes; the network saving
 * on repeat navigation belongs to units 2 and 3.
 *
 * Deliberately: no adminFetch/writeAdmin/fetch/useEffect (guard-pinned in
 * admin-loading-boundary.test.ts — a boundary that fetched would turn every
 * hover-prefetch into server work). No caching headers, no auth logic —
 * this file cannot change either: middleware owns the gate exactly as
 * before, and a loading boundary never runs it.
 */
export default function AdminLoading() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading">
      <div className="skeleton h-6 w-40" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="bg-white rounded-lg border border-gray-100 p-5">
            <div className="skeleton h-3 w-20 mb-3" />
            <div className="skeleton h-7 w-12" />
          </div>
        ))}
      </div>
      <div className="bg-white rounded-lg border border-gray-100 p-5 space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="skeleton h-3 w-full" />
        ))}
      </div>
    </div>
  );
}
