/**
 * Route-level loading skeleton for the public storefront. Server pages are
 * per-request (they read the DB and the visitor's store), so this boundary is
 * what a shopper sees for the first few hundred milliseconds of a navigation.
 * It mirrors the real layout's rhythm — header spacing, hero band, card grid —
 * so the page never reflows violently when the data lands.
 */
export default function PublicLoading() {
  return (
    <div className="container-page py-6 sm:py-8" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading page…</span>
      <div className="skeleton h-[360px] w-full rounded-[28px] sm:h-[460px]" />
      <div className="mt-8 grid grid-cols-2 gap-6 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-10 w-full" />)}
      </div>
      <div className="mt-10 h-6 w-56 rounded skeleton" />
      <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton aspect-[4/3] w-full rounded-[18px]" />)}
      </div>
    </div>
  );
}
