# Premium Editorial Commerce — implementation record (2026-12-09)

Status: **implemented and verified in an isolated preview**. Not deployed. Production data untouched.
Branch: `arena/cc60ef82-alaya-insider-from-scratch`, base `02fa644`.

## Scope

Workstream (3) of the 2.0 mandate: carry the Design Arena / MotionSites "Premium Editorial
Commerce" direction into the **existing Next.js 16.5 app**. No second frontend was created and
the Vite prototype was used as a visual reference only.

The change is **presentation-only**: design tokens, CSS, and a handful of hard-coded colour
literals. No markup structure, routes, data model, product record, affiliate destination or
URL was added, removed or rewritten.

## What was actually wrong

The storefront was fighting itself. Two later layers overrode the original editorial palette:

- a second `:root` block in `src/app/globals.css` (~line 1009) — an amber "brand" plus a
  saturated forest-green "shop" surface;
- a `.storefront …` override block (~line 1183) applied by `src/app/(public)/layout.tsx:38`
  that re-declared `--cream`, `--card-line`, `--forest`, `--brand`.

The result read as a generic marketplace rather than editorial commerce.

## Token system now

| Token | Old | New |
| --- | --- | --- |
| `--brand` | `#d2b1a0` (amber) | `#1f2b33` (deep ink) |
| `--forest` | `#355e5a` (saturated green) | `#1b2a26` (deep slate-green) |
| `--cream` / ground | `#f1eeeb` | `#f6f2ec` (warm ivory) |
| card ground | `#f6f1e9` | `#fbf9f6` (ivory paper) |
| `--stone` | — | `#eae4da` (new) |
| `--stone-deep` | — | `#d8d0c4` (new) |
| ink muted | `#51435a` (plum) | `#131f1c` |
| brass accent | — | `#b08a52` (new, eyebrows/rules) |

Structural changes: `shop-card` radius 14px → 4px, serif card titles, softer hover (border +
soft shadow instead of lift), stone tile art at 3px, brass `.section-eyebrow`, fluid serif
`.section-title`, and a wider editorial row-gap (2.25rem) on `.product-grid`.

Files touched: `src/app/globals.css`, `src/app/(public)/page.tsx`,
`src/components/public/{CategoryShowcase.module.css, ProductCard, ProductRail, Header,
CompareBadge, SavedBadge, ExploreTogether}`.

## Two colour sources that were NOT in `src/`

Worth recording, because both looked like build contamination and neither was:

1. **Alpha-suffixed `#30243b…` and `rgba(48,36,59,…)`** in the compiled bundle had no `#hex`
   match in source. They were written as `rgba(48,36,59,.06)` / `.58` / `.45` plus a
   `#d9cece` border in the `.storefront` block. All retinted to ink/stone alpha.
2. **A residual `bg-[#f6f1e9]` utility** survived the rebuild. It comes from Tailwind v4's
   automatic source scanning picking up `PROMPT-STOREFRONT-PRESENTATION.md` (a prose prompt
   file that quotes the class name). It has **no consumer** — verified by grepping the rendered
   HTML of `/`, `/products` and a PDP, which contain zero `bg-[#f6f1e9]` and the expected
   count of `bg-[#eae4da]`. Left alone deliberately: editing the generator is out of scope.

## A regression this work caused, and the fix

A blanket `#f6f1e9 → #eae4da` replacement also rewrote palette entry 0 in
`src/lib/product-placeholder.ts`. That palette is the source of the **86 committed placeholder
SVG tiles**, and `src/lib/__tests__/product-tiles.test.ts` guards the pair against drift
("no drift"). The test caught it. The palette was reverted rather than regenerating 86
artwork files: the tile ground is intentional warm paper and does not need to match the new
`--cream`. `src/lib/product-placeholder.ts` is now byte-identical to `02fa644`.

Lesson: the drift test is load-bearing. Never bulk-replace a hex that appears in generated
artwork sources.

## Evidence

- `npx tsc --noEmit` — clean.
- `npm run build` — compiled successfully, exit 0.
- Isolated preview on **port 3300** against `.tmp/design.db` (a throwaway DB seeded with the
  app's own 21-product shipped demo catalogue, `SEED_CATALOGUE=1`; **not** production data).
- 14 key routes return **200**: `/`, `/products`, `/product/[slug]`, `/categories`,
  `/category/fashion`, `/brands`, `/brand/away`, `/collections`, `/compare`, `/saved`,
  `/search`, `/journal`, `/about`, `/contact`.
- **Crawl: 220 internal routes visited, 0 failures** (`/tmp/crawl.mjs`, follows every internal
  `href` from `/`, skipping `/api`, `/go`, `/md`, `/_next` and static assets).
- All three stylesheets linked by `/` (`/_next/static/css/*.css`, 108,538 bytes concatenated —
  note the **webpack** build serves CSS from `static/css/`, Turbopack from `static/chunks/`)
  contain `--brand:#1f2b33`, `--stone:#eae4da`, `--ivory-paper:#fbf9f6` and **zero**
  occurrences of `d2b1a0`, `355e5a`, `51435a`, `f1eeeb`, `e7e0df`, `e4c9bb`, `d9cece`,
  `30243b`.
- The preview server must be **restarted after a rebuild**. A `next start` that booted before
  `next build` keeps serving the previous build's CSS (`static/chunks/...` while the new one
  emits `static/css/...`). This was observed and corrected here; it is the exact failure
  `src/lib/build-marker.ts` documents at length.



### About the failing tests (all environmental — none is a defect)

The full suite is not green in this sandbox, and the failures move around depending on
working-tree state, which is the tell. Each one was chased to its actual cause:

| Suite | Cause, established by experiment |
| --- | --- |
| `product-tiles` (drift) | **Caused by this work, fixed.** A blanket hex replace hit a placeholder-artwork palette; reverted. Passes. |
| `committed-identity.guard` | `.build-identity.json` is generated by `scripts/bake-committed-identity.mjs`, which refuses to bake while the tree is dirty — and an untracked `AGENTS.md` keeps it dirty. In a **clean worktree** it re-baked 2068 files and the suite **passes 6/6**. |
| `build-marker` | `devFallbackMarker()` reads `.git/HEAD` as a path. In a git *worktree* `.git` is a file, so the read throws. In the real clone it **passes**. |
| `app-rev.guard` | Compares the `.next` build marker against `HEAD`. Fails right after a commit until the next build, otherwise passes. This is the deploy-fingerprint guard doing its job. |
| `verify-db-backup.guard` | Passes 10/10 in isolation; order-sensitive when the whole suite shares one process. |

Best numbers obtained, three ways:

- **This clone, in CI order** (bake identity -> `next build --webpack` -> write build marker ->
  `jest --runInBand`): **2834 passed / 2971 total, 3 failed** — 2 from `committed-identity`
  (dirty tree: untracked `AGENTS.md`) and 1 from `verify-db-backup` (order-dependent; 10/10 when
  run alone).
- **Clean worktree after `npm run build`**: **2836 passed, 1 failed**, the single failure being
  `build-marker`, which cannot work in a worktree (see table).
- **Development tree before the commit**: 2833 passed, 4 failed (the extra one was the
  placeholder-tile drift this commit fixes). The remaining failures are artifacts of a dirty tree, a worktree, or a stale `.next` —
exactly the states CI never tests in, since `.github/workflows/ci.yml` builds at step
"Build production application" *before* "Run full regression suite".

## Deploy status — and why this is not deployed

`DEPLOYMENT.md` states the production host is the **Hostinger hPanel Node.js runtime** and that
**"Push to `main` IS the deploy"** (rollback = revert-and-push; env vars live in hPanel, there is
no `.env`). A standing constraint forbids pushing `main` from this branch. Separately, the
preservation gate is still unmeasured (0 of 7 gates), so shipping this would replace a live
storefront's presentation while the data-integrity exit criteria remain unmet.

Therefore: design work is **ready to land**, but landing it is a `main` push, which is blocked
twice over. It is committed on the working branch and reviewable now.

## Reproduce the preview

```bash
rm -f .tmp/design.db*
DATABASE_PATH=.tmp/design.db SEED_CATALOGUE=1 \
  AUTH_SECRET=dev-only-not-production ADMIN_SEED_PASSWORD=dev-only \
  PORT=3300 npx next start -H 0.0.0.0
```

Port 3000 is occupied in this sandbox by an unrelated process; use 3300.
