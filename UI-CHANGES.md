# UI changes

Working notes for the storefront UI pass. One entry per task.

## 1. Branded 404 and error pages
Rewrote `not-found.tsx`, `error.tsx` and `global-error.tsx` on the paper/ink/line system with a serif h1, primary + outline actions and quiet secondary links. The global boundary is inline-styled so it survives a missing stylesheet. Also removed `src/app/(public)/loading.tsx`, the root loading boundary that streamed before `notFound()` and turned product 404s into 200s. Verified: `/nope` and `/product/nope-xyz` both return 404, `/` 200; tsc and ESLint clean.
