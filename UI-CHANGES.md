# UI changes

Working notes for the storefront UI pass. One entry per task.

## 1. Branded 404 and error pages
Rewrote `not-found.tsx`, `error.tsx` and `global-error.tsx` on the paper/ink/line system with a serif h1, primary + outline actions and quiet secondary links. The global boundary is inline-styled so it survives a missing stylesheet. Also removed `src/app/(public)/loading.tsx`, the root loading boundary that streamed before `notFound()` and turned product 404s into 200s. Verified: `/nope` and `/product/nope-xyz` both return 404, `/` 200; tsc and ESLint clean.

## 2. Self-hosted fonts
Moved Inter and Fraunces from the Google Fonts stylesheet to `next/font/google` with `display: swap`, `adjustFontFallback`, and `--font-sans` / `--font-display` variables on `<html>`. Tailwind and the CSS type primitives now read those variables. Removed both preconnect tags and the external stylesheet. Verified the built CSS declares both faces with `/_next/static/media/*.woff2` sources, the HTML has no external font refs, and the homepage renders `font-display`.
