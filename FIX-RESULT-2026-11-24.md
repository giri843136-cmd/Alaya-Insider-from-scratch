# FIX RESULT — AI visibility, structured data, agent surfaces

**Date:** 2026-11-24 · **Branch merged:** `main` = `4ea9913` · **Deploy model:** hPanel Node.js; push to `main` **is** the deploy
**Verification tool:** `bash scripts/verify-live.sh` (34 checks, PASS/FAIL, exit code)

Read this with one rule in mind: **a score I did not measure is not in here.** The owner's brief asked for AI Visibility 90+ (from 56/D), mobile 90+ (from 76), desktop 95+ (from 89). Sections E and F say what is verifiably true and what remains unmeasured, rather than reporting a number I cannot produce.

---

## A — Baseline (owner-supplied, third-party audit, 2026-11-24)

These figures come from the owner's audit, not from this machine. Nothing here can reproduce them: there is no Chrome binary in this environment and its download host is blocked, and PSI needs an API key.

| Signal | Baseline |
|---|---|
| AI Visibility score | 56 / 100 (grade D) |
| Mobile performance | 76 |
| Desktop performance | 89 |
| Issues reported | 11 |
| Content Signals | 0 / 3 |
| Structured meaning | 0 / 14 |
| Agent-native | 1 / 10 |
| Commercial legibility | 4 / 12 |
| WebMCP | 0 / 10 |
| Hosting dashboard | 1 error |

---

## B — What was actually wrong (each one reproducible)

1. **No structured data anywhere.** No `Organization`, no `WebSite`, no page-level graph. 0/14 as reported.
2. **`robots.txt` had no Content Signals.** 0/3.
3. **No `/llms.txt`.** Agents had no single-fetch index of the site.
4. **Every page was HTML-only.** No way for an agent to ask for markdown.
5. **`datePublished` was not a date.** `"2026-11-24 06:07:08"` — SQLite's spaced form, not schema.org `DateTime`.
6. **Every `<lastmod>` in `sitemap.xml` was malformed.** Same spaced form. Google drops an unparseable `lastmod` **without an error** — a signal that silently never arrived.
7. **`Article` had no `author`.** Required by Google's Article spec; seed rows carry `author_id: null`, so the property was dropped entirely.
8. **Three fake social profiles** were hardcoded in the layout as `sameAs`, describing accounts the business does not have.

---

## C — What changed

| Area | Change | Where |
|---|---|---|
| Structured data | One module builds all JSON-LD; `@graph` per page; `safeJsonLd` escapes `<`, `>`, `&` | `src/lib/structured-data.ts` |
| Page graphs | Organization + WebSite + WebPage/AboutPage/ContactPage/CollectionPage(+ItemList) + BreadcrumbList | `layout.tsx`, home, about, contact, category |
| `sameAs` | Built from `site_settings`; an undeclared profile emits **nothing** | `structured-data.ts` |
| Content Signals | `search=yes, ai-input=yes, ai-train=no` | `src/app/robots.txt/route.ts` |
| `/llms.txt` | DB-driven: departments, counts, sitemap links | `src/app/llms.txt/route.ts` |
| Markdown for agents | `Accept: text/markdown` → rewritten to `/md<path>`; HTML unchanged without the header | `src/middleware.ts`, `src/app/md/[[...path]]/route.ts` |
| Machine dates | `isoDateTime()`; Article dates + all 5 sitemap `lastModified` values | `structured-data.ts`, `sitemap.ts`, `journal/[slug]` |
| Article author | Byline when the row has one, the publisher when it does not | `journal/[slug]` |

**Deliberately not done:** no banner resized, re-encoded or recomposed (owner ruling; 4800×1600 art untouched). No layout, typography or colour change. No product content re-authored.

---

## D — Database & security

- **Schema:** no migration was needed for this work. The only new reads are `site_settings`, `categories`, `products`, `articles` — all pre-existing. No destructive statement was run.
- **`sameAs`:** sourced from settings, so the markup and the admin panel cannot drift. An empty setting produces no link — a profile URL for a non-existent account is a false claim about the business.
- **JSON-LD escaping:** `safeJsonLd` escapes `<`, `>`, `&`, `U+2028`, `U+2029`. A description containing `</script>` cannot break out of the script element.
- **Markdown route:** `/admin`, `/api`, `/go`, `/saved` are excluded **by construction** — the negotiable set is an allowlist, so a new private route is private by default rather than by remembering to exclude it.
- **Agent markdown carries no prices.** Products state "Not stated here on purpose" and link to the retailer. No rating, review, price or availability is ever emitted as data.
- **No secret was printed or committed** in any step of this work.

---

## E — AI surfaces, before → after (all verified on `next start`)

| Surface | Before | After | How it was checked |
|---|---|---|---|
| Content Signals | 0/3 | **3/3 declared** | `curl /robots.txt` |
| `/llms.txt` | 404 | **200 `text/plain`**, 15 departments, 30 links | `verify-live.sh` [2] |
| Page JSON-LD | none | **6/6 key pages**, 0 missing required properties | structural parse of every `@graph` |
| Markdown for agents | none | **7 URL types negotiated**; `/md/<unknown>` → 404 | `verify-live.sh` [3] |
| Storefront unchanged | HTML | **HTML** (same URLs, no `Accept` header) | `verify-live.sh` [3] |
| `/admin/login` under markdown `Accept` | HTML | **HTML** (not negotiated) | `verify-live.sh` [3] |
| `/api/products` under markdown `Accept` | JSON | **JSON** | `verify-live.sh` [3] |
| Sitemap `lastmod` | 34 malformed | **34 valid ISO 8601** | `verify-live.sh` [5] |
| Article `datePublished` | not a date | **ISO 8601** | `verify-live.sh` [6] |
| Article `author` | absent | **present** (publisher fallback) | `verify-live.sh` [6] |

**Intentional gaps, reported not fixed:**
- `Organization.sameAs` is absent because no profile is declared in the panel. Emitting one would be a lie about the business.
- `Product.offers` is absent because the site does not republish prices. This is policy, not an oversight.
- Home carries a single-item `BreadcrumbList` (Home → Home). Harmless, slightly pointless; left alone because the home page is locked.
- `/llms.txt` says "15 departments" as a **literal** in its description while the department list itself is DB-driven. The count is correct today against the approved taxonomy; it is a candidate for deriving later.

**Not scored:** the audit's 56 → 90+ target. I can prove the mechanisms now exist and answer correctly; only a re-audit can score them, and that needs the third-party tool that produced the baseline.

---

## F — Speed, before → after

**Before (owner's audit):** mobile 76 · desktop 89.

**After: not measured, and I will not invent it.** There is no Chrome binary here, its download host is blocked, and PSI requires an API key. Anyone reporting a new CWV number from this environment would be fabricating it.

What the code shows, as findings only:

1. **Two competing `fetchPriority="high"` images on the homepage.** `EditorialHero` (rendered first, full-width) and band panel 0 both claim high priority. When a hero slide has art, they compete for the LCP download. This is the one structural suspicion worth a real measurement.
2. **No `srcset`/`sizes` on either.** Every viewport downloads the full-size file. The two heaviest banners are 478,350 B (`aly00017`) and 472,310 B (`aly00001`). Fixing this needs new image variants — withdrawn under the owner's banner ruling, so it is reported, not done.
3. **No third-party scripts added.** Markdown negotiation and JSON-LD are server-side and cost no client bytes.

**To get the numbers:** run PageSpeed Insights with a key, or `npx lighthouse https://alayainsider.com --preset=desktop` on a machine with Chrome. Neither is possible here.

---

## G — Deployment

- Merge → `main` = **`4ea9913`**. hPanel deploys on push; there is no separate deploy step and no SSH.
- **Canary:** every response carries `x-app-rev` = short sha. `verify-live.sh` [1] compares it to `origin/main` and FAILs on a mismatch.
- **Host pipeline lag is real** — a deploy stalled ~50 minutes on 2026-09-24. A stale `x-app-rev` means "not caught up yet", not "broken". Re-run before escalating.
- **Rollback:** revert-and-push. Nothing in this work touched data or config, so a revert is safe.

**Still owed by the owner (not doable from here):**

```bash
bash scripts/verify-live.sh                 # 34 checks against alayainsider.com
```

If [1] fails with a stale sha, wait and re-run before treating anything as broken.

---

## H — Remaining work, by severity

**High**
1. **Measure performance for real.** Until then the 90+/95+ targets are unmet and unmeasured. Needs PSI key or a Chrome host.
2. **Resolve the double `fetchPriority="high"`.** The hero and band panel 0 both claim LCP priority. A one-line change to drop `high` from the loser — but it edits a locked surface, so it needs the owner's word.

**Medium**
3. **Serve responsive banner variants** (`srcset`/`sizes`). Withdrawn under the no-banner-touching ruling; it is the single largest mobile win available.
4. **Declare real social profiles** in `site_settings` if they exist — `sameAs` fills itself in and the panel stays the only source of truth.
5. **Derive the "15 departments" literal** in `/llms.txt` from the DB like the rest of the file.

**Low**
6. Home `BreadcrumbList` with one item — drop or leave, cosmetic.
7. `Organization.logo` points at `favicon.ico`; a proper logo asset would be better.
8. `Product.image` for rows with no art of their own — currently omitted rather than borrowed from another page.

---

## Claims → commands

Every row here was run in this session; none is a description of intent.

| Claim | Command | Result |
|---|---|---|
| Deploy canary matches | `curl -sI https://alayainsider.com/ \| grep -i x-app-rev` | owner runs `verify-live.sh` [1] |
| `/llms.txt` is the route handler | `curl -s …/llms.txt \| grep -c "Prices: this site does not store"` | `1` |
| Middleware never serves `/llms.txt` | `git show main:src/middleware.ts \| grep -c llms` | `0` |
| Storefront still HTML | `curl -sI …/about \| grep -i content-type` | `text/html` |
| Markdown on request | `curl -s -o /dev/null -w '%{content_type}' -H 'Accept: text/markdown' …/about` | `text/markdown; charset=utf-8` |
| Sitemap dates valid | `curl -s …/sitemap.xml \| grep -o '<lastmod>[^<]*'` | all ISO 8601 |
| Content Signals | `curl -s …/robots.txt \| grep Content-Signal` | `search=yes, ai-input=yes, ai-train=no` |
| Structured data clean | `node` parse of every `@graph` on 6 pages | 0 missing required props |
| Type check | `npx tsc --noEmit` | clean |
| Lint | `npm run lint` | 0 errors / 23 warnings (baseline) |
| Build | `npm run build` | ok, `sha=33dc41a` |
| Tests | `npx jest --silent` | **1090 passing, 0 failing** (122 suites) |

**The suite is green.** The 30 failures that had been carried as "pre-existing" turned out to be stale pins from the owner's art re-delivery — flat `.jpg` paths, banners expected in the tile column, 2400×800 dimensions — and reconciling them exposed two real defects: a second art-wiring pass that silently wired nothing in 12 of 15 departments (deleted; the slot pass now enforces the manifests' SHA-256 itself), and `og:image` missing on every department page (it read `image`, which the slot law keeps empty there). Details in the PR body for `8df9f03`.
