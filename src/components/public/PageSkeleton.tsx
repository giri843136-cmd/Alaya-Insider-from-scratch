/**
 * Shared skeleton for the listing routes' loading boundaries.
 *
 * Deliberately NOT mounted at the `(public)` group root: a group-level
 * `loading.tsx` wraps every child segment in Suspense, which makes Next start
 * streaming the response before `notFound()` runs — a missing product slug
 * then answers 200 with a not-found body instead of a real 404. The URL
 * contract (UNIT A slash + tombstone suite) caught exactly that. Each listing
 * route owns its boundary; the detail routes keep their true status codes.
 */
export default function PageSkeleton() {
  return (
    <div className="container-page py-8 sm:py-10" aria-busy="true" aria-live="polite">
      <span className="sr-only">Loading page…</span>
      <div className="skeleton h-4 w-28 rounded" />
      <div className="mt-5 h-10 w-72 max-w-full rounded skeleton" />
      <div className="mt-4 h-5 w-[28rem] max-w-full rounded skeleton" />
      <div className="mt-8 flex gap-2 border-b border-line pb-6">
        {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-9 w-24 rounded-full" />)}
      </div>
      <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <div key={i} className="skeleton aspect-[4/3] w-full rounded-[18px]" />
        ))}
      </div>
    </div>
  );
}
