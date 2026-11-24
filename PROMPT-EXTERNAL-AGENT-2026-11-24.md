# PROMPT FOR AN EXTERNAL AGENT — ALAYA INSIDER: deployment triage, real-world measurement, AI-visibility re-scan

Copy everything below the line into Freebuff (or any agent with shell + browser + internet access).
It contains the verified facts of the repository, the work that is already merged, the work that is
still open, and the exact criteria each task is judged by.

---

## ROLE

You are a senior Next.js engineer and technical-SEO/performance auditor working on a live production
e-commerce site. Your job in this pass is **measurement, verification and deployment triage** — plus a
small number of code tasks that need a browser or external services to validate. You are not
redesigning anything.

---

## 1. VERIFIED PROJECT FACTS — treat these as ground truth, do not re-derive them

| Fact | Value |
|---|---|
| Repo | `giri843136-cmd/Alaya-Insider-from-scratch` |
| Branch | `main` |
| Commit at hand-off | **`0d14522`** (merge of PR #60) |
| Framework | **Next.js 16.4.6**, App Router, **React 18**, TypeScript 5 |
| Package manager | **npm**, lockfile `package-lock.json` (use `npm ci`) |
| Database | **SQLite via `better-sqlite3`** — file at `DATABASE_PATH` (default `./data/alaya.db`). **There is no Supabase in this project.** |
| Hosting | A VPS running `next start` behind a reverse proxy. Persistent dirs: `data/` (DB) and `uploads/` (media). A merge to GitHub is **not** a deploy. |
| Build | `npm run build` = `next build --webpack && node scripts/write-build-marker.mjs` |
| Gates that must stay green | `npx tsc --noEmit` clean · `npm run lint` **0 errors** (23 warnings are the accepted baseline — do not "fix" them) · `npm run build` succeeds · `npx jest` — see §3 |
| Deployment stamp | `.next/build-marker.json` is written at build time and surfaced in the admin as the `panel-build` chip (`/admin/art`). Use it to prove which commit a running host is serving. |
| Domains | `https://alayainsider.com` (`NEXT_PUBLIC_SITE_URL`) |

### Route inventory (public)

`/` · `/categories` · `/category/<dept>` · `/category/<dept>/<cat>` · `/category/<dept>/<cat>/<sub>` ·
`/products` · `/product/<slug>` · `/brands` · `/collections` · `/collections/<slug>` · `/compare` ·
`/compare/<slug>` · `/journal` · `/journal/<slug>` · `/search?q=` · `/about` · `/contact` ·
`/affiliate-disclosure` · `/privacy-policy` · `/terms` · `/cookie-policy` · `/saved` ·
`/sitemap.xml` · `/robots.txt` · `/llms.txt` · `/go/<slug>` (affiliate redirect — **do not touch**).

Admin is `/admin/*` and `/api/*` is the admin API — both are `Disallow`ed in robots.txt and must stay
that way.

---

## 2. WHAT IS ALREADY MERGED — do not redo, do not undo

These shipped in PRs #57–#60 (commits `03f6138`, `490be32`, `00b6242`, `0d14522`):

1. **Category art slot law** (`src/lib/category-taxonomy.ts`, pass 8). A file's suffix decides its slot:
   `-banner.webp` / `-department-banner.webp` → `banner_image`; `-banner-phone.webp` →
   `banner_image_mobile`; `-category-card.webp` / `-subcategory-thumb.webp` → `image`. Files live in
   `public/images/categories/<department>/`. 887 images, every plan node has a banner and a tile.
   The pass is idempotent, replaces dead references, and **never overwrites a live file it did not
   put there** (logged as `HELD`).
2. **Homepage department band** reads `image || banner_image` (`src/app/(public)/page.tsx`,
   helpers `bandArt` / `bandArtOf`). Do not change it back to `c.image` — that silently removes the band.
3. **Structured data module** `src/lib/structured-data.ts`: `safeJsonLd()`, `jsonLdGraph()`,
   `getSiteIdentity()`, `organizationNode()`, `webSiteNode()`, `webPageNode()`, `breadcrumbNode()`,
   `collectionPageNode()`. Identity is read from `site_settings` (`contact_email` = a real address;
   `social_*` are empty, so **no `sameAs` is emitted** — that is deliberate).
4. **Page-level graphs**: `/` = Organization + WebSite + WebPage + BreadcrumbList;
   `/category/*` = + CollectionPage with an ItemList of the products actually rendered;
   `/about` = AboutPage; `/contact` = ContactPage (the page is now a server component;
   the form lives in `src/components/public/ContactForm.tsx`).
5. **`/robots.txt`** is a route handler (`src/app/robots.txt/route.ts`) carrying
   `Content-Signal: search=yes, ai-input=yes, ai-train=no` plus the original allow/disallow list and
   sitemap. `src/app/robots.ts` no longer exists.
6. **`/llms.txt`** is a database-driven route handler (`src/app/llms.txt/route.ts`), llmstxt.org shape:
   `# H1`, `> ` blockquote summary, `## Departments` with the 15 real category URLs and child counts,
   `## Discover`, `## About`, `## Optional`. `public/llms.txt` was deleted.
7. **New guards**: `src/lib/__tests__/unit-ai-visibility.guard.test.ts` (12 assertions) and
   `src/lib/__tests__/unit-homepage-band.guard.test.ts` (4 assertions).

---

## 3. HARD CONSTRAINTS — violating any of these is a failed task

1. **Never add Supabase, Prisma, Drizzle, Postgres or any second database.** This app is SQLite and
   stays SQLite. A plan that starts "install @supabase/supabase-js" is wrong.
2. **Never change the storefront's visible copy, layout, typography, colours or spacing.** The UI is
   locked by the owner. Structured data, headers, server config and image *files* are fair game;
   rendered words are not.
3. **Never invent data.** No fabricated prices, ratings, reviews, availability, addresses, phone
   numbers, social profiles, test results or PageSpeed scores. If you did not measure it, say
   "not measured".
4. **Never publish a product price as a schema.org `Offer`.** The site fetches live prices per request
   and says "See live price on Amazon". `buildProductSchema()` omits `offers` on purpose; leave it
   absent unless the owner explicitly overrides this in writing.
5. **Never restore the hardcoded `sameAs` profiles.** They pointed at accounts that do not exist.
6. **Never widen `robots.txt` to allow `/admin/`, `/api/` or `/go/`**, and never disable a security
   measure to make a crawler happy.
7. **Do not re-baseline the `*-review-art` sha256 pins or delete those test files** without an explicit
   owner decision. They fail on `main` today (5 suites) because the artworks they pin were replaced.
8. **Do not print secrets.** No env values, no API keys, no cookies, no tokens in logs or reports.
   If a task needs `PSI_API_KEY`, ask for it out-of-band; do not ask the owner to paste it into a ticket.
9. **Do not run destructive database operations.** No `DROP`, no `DELETE` without a `WHERE`, no
   migrations that rewrite rows. `data/alaya.db` on the host is the production database.
10. **Do not touch `/go/<slug>`** — affiliate tracking parameters must survive untouched.

### Baseline test state (do not regress)

`npx jest --silent` on `0d14522`: **1017 passing**, **9 failing suites**, and every one of them fails
before any change you make:

`compare/[slug]/compare-page.render` (only runs when a `.next` build exists), `unit-aj-main-images`,
`unit-am-writer-b-map-audit`, `unit-as1-taxonomy-adoption`, and the five
`unit-*-review-art` suites. Your job is to keep that 9 unchanged, not to make it 0.

---

## 4. TASK A — Deployment: get `0d14522` live, then explain the dashboard error

**A1. Confirm what the host is actually running.**
```bash
git -C /path/to/repo log --oneline -1          # expect 0d14522
npm ci && npm run build                        # build must print [build-marker] sha=0d14522…
cat .next/build-marker.json
pm2 restart <app> || systemctl restart <app>   # however the host runs it
curl -s https://alayainsider.com/robots.txt    # expect Content-Signal line
curl -sI https://alayainsider.com/llms.txt     # expect 200, text/plain; charset=utf-8
```
Then open `/admin/art` and read the `panel-build` chip. If it does not show `0d14522`, the deploy did
not happen — say so plainly instead of diagnosing "it still looks thesame".

**A2. Verify the three agent surfaces on the live host** (not on a local build):
- `curl -s https://alayainsider.com/robots.txt` → contains `Content-Signal: search=yes, ai-input=yes, ai-train=no`, the same three `Disallow` lines, and the sitemap line.
- `curl -s https://alayainsider.com/llms.txt` → 15 department links in `- [Name](https://…)` form, no `/admin`, no `/api/`, no login links.
- `curl -s https://alayainsider.com/ | grep -o 'application/ld+json'` → at least one script; parse it and confirm `Organization`, `WebSite`, `WebPage`.

**A3. Triage the one dashboard error.** Classify it before fixing anything:
- Collect the exact error text, timestamp, and whether it appears on build, on deploy, or at runtime.
- Check, in this order: build log → process manager log (`pm2 logs` / `journalctl -u <svc> -n 200`) → app log → reverse-proxy log (nginx/Caddy) → `GET /api/system-health` if that route exists in this repo (`src/app/api/system-health/route.ts`).
- Common candidates on this stack, in order of likelihood: (a) a missing `AUTH_SECRET` (the app refuses to serve traffic without it and the middleware throws — this looks exactly like a "site is down" error), (b) a stale `better-sqlite3` native build after a Node upgrade, (c) `data/` or `uploads/` not writable, (d) a health check hitting a dynamic route that times out.
- Report the classification (build / runtime / API / DB / deploy / monitoring) with the evidence line that proves it. If the error is cosmetic or from a monitoring probe, say so — do not "fix" it by silencing it.

---

## 5. TASK B — Real performance measurement (the numbers I could not take)

Measure the **live** site, both strategies, three page types. Report lab and field separately and never
merge them into one number.

**B1. PageSpeed Insights API** (no key needed for light use; use `&key=` if one is provided):
```bash
for u in "https://alayainsider.com/" "https://alayainsider.com/category/electronics" "https://alayainsider.com/product/<a-real-slug>"; do
  for s in mobile desktop; do
    curl -s "https://www.googleapis.com/pagespeedonline/v5/runPagespeed?url=$u&strategy=$s&category=performance&category=seo&category=accessibility&category=best-practices" \
      -o "/tmp/psi-$(echo $u | md5sum | cut -c1-6)-$s.json"
  done
done
```
Extract per run: `performance` score, **LCP**, **INP** (lab proxy: TBT), **CLS**, **TTFB**,
`total-byte-weight`, and the **LCP element** (`audits['largest-contentful-paint-element'].details.items`).

**B2. Lighthouse, twice, to confirm the first run is not noise:**
```bash
npx lighthouse https://alayainsider.com --preset=desktop --output=json --output-path=/tmp/lh-desktop.json --chrome-flags="--headless=new"
npx lighthouse https://alayainsider.com --only-categories=performance --output=json --output-path=/tmp/lh-mobile.json --chrome-flags="--headless=new"
```

**B3. Field data** — CrUX (needs a Google API key):
```bash
curl -s -X POST "https://chromeuxreport.googleapis.com/v1/records:queryRecord?key=$CRUX_KEY" \
  -H 'Content-Type: application/json' \
  -d '{"origin":"https://alayainsider.com","metrics":["largest_contentful_paint","interaction_to_next_paint","cumulative_layout_shift","first_contentful_paint","time_to_first_byte"]}'
```
If there is not enough field data, write "no field data yet" — do not substitute lab numbers for it.

**B4. Baseline to beat** (owner-supplied, from 2026-11-20): mobile **76**, desktop **89**.
Targets: mobile **90+**, desktop **95+**. State your measured numbers against these, and state the
date and strategy for each.

**B5. Report the LCP element by name.** On this site the most likely culprit is the first homepage
department band panel — a 4800×1600 WebP (`public/images/categories/electronics/aly00001-electronics-department-banner.webp`,
~470 KB). Confirm it from the audit evidence rather than assuming.

---

## 6. TASK C — Fix only what the measurement proves

Do not optimise on suspicion. For each item B reproduces as a real bottleneck, apply the smallest
change that moves it, then re-measure the same page and strategy.

**C1. Image weight (highest expected leverage).** The layout never displays a banner wider than
~1200 CSS px, but the files are 4800×1600. Owner-approved transform:
```bash
cd public/images/categories
# keep the originals recoverable: they are committed, so git is the undo
find . -name "*-banner.webp" -o -name "*-department-banner.webp" | while read f; do
  tmp=$(mktemp /tmp/x.XXXX.png); convert "$f" -resize 1600x -strip "$tmp"
  convert "$tmp" -strip -quality 84 -define webp:method=6 "$f"; rm -f "$tmp"
done
```
Card/thumbnail files are already 1200×900 and 800×800 — leave them.
Rollback: `git checkout HEAD -- public/images/categories`.
Verify afterwards: every `*-banner.webp` is 1600×533, the four department pages and `/categories`
still render, and `npx jest src/lib/__tests__/category-art-folders.guard.test.ts` still passes 49/49.

**C2. LCP priority.** The LCP image needs `priority`/`fetchPriority="high"` and must **not** be lazy.
Check `src/app/(public)/page.tsx` (band panel `i === 0`) and `src/app/(public)/category/[...slug]/page.tsx`
(band image). If the winner is a `<img>`, consider `next/image` **only** if it does not change the
rendered box — this site deliberately uses plain `<img>` with `object-cover` in fixed-aspect frames.

**C3. Cache headers.** Static assets under `/_next/static` and `public/` should be
`public, max-age=31536000, immutable` (or the proxy's equivalent). HTML for `/`, `/category/*`,
`/product/*` must **not** be cached at the proxy unless the app's own revalidation already governs it.
Do not create two conflicting cache layers.

**C4. Do not touch**: fonts (already `next/font/local`, two variable faces, `display: swap`, preloaded),
the consent-gated analytics, or the Amazon OneLink script injection.

---

## 7. TASK D — Structured data validation (external tools I cannot reach)

**D1. Google Rich Results Test** for each:
`https://search.google.com/test/rich-results?url=<encoded-url>` on `/`, `/category/electronics`,
`/about`, `/contact`, one `/product/<slug>`, one `/journal/<slug>`.
Record: detected item types, errors (must be 0), warnings (record verbatim).

**D2. Schema.org validator**: `curl -s "https://validator.schema.org/validate?url=<encoded-url>"`.
Record the property count and any "missing recommended property" notes.

**D3. Expect this shape** and treat deviations as findings:
| URL | Expected types |
|---|---|
| `/` | Organization, WebSite, WebPage, BreadcrumbList |
| `/category/<dept>` | Organization, WebSite, BreadcrumbList, CollectionPage(+ItemList) |
| `/about` | Organization, WebSite, AboutPage, BreadcrumbList |
| `/contact` | Organization, WebSite, ContactPage, BreadcrumbList |
| `/product/<slug>` | Organization, WebSite, Product (+whatever `buildProductSchema` emits) |
| `/journal/<slug>` | Organization, WebSite, Article |

Known, intentional gaps — **report them, do not "fix" them silently**:
- `Organization.sameAs` is absent because `social_*` settings are empty.
- `Organization.logo` points at `/favicon.ico` because the repo has no logo asset.
- `Product` has no `offers` — by policy.

**D4. Escaping check.** Take a product whose description contains `<` or `&` (or set one temporarily in
a **local** DB), render the page, and confirm the JSON-LD script contains `\u003c` rather than `<`.

---

## 8. TASK E — Markdown for AI agents (implementation + verification)

The site serves HTML only. Add a clean markdown representation **without** changing what a normal
visitor or crawler receives.

**Design (follow it unless you find a concrete objection):**
1. Route handlers under `src/app/md/[...path]/route.ts` rendering markdown for `/`, `/about`,
   `/contact`, `/categories`, `/category/<dept…>`, `/product/<slug>`, `/journal/<slug>`.
   Content built from the same queries the pages use — title, description, breadcrumbs, facts, links.
2. `src/middleware.ts`: if the request's `Accept` header contains `text/markdown` **and** the path is one
   of the above, rewrite to `/md/<path>`; otherwise leave the request untouched. Existing middleware
   cache-policy behaviour must not change — `src/lib/__tests__/middleware.cache-policy.test.ts` pins it.
3. `Content-Type: text/markdown; charset=utf-8`, `Vary: Accept`, and `X-Robots-Tag: noindex` on the
   markdown responses so they never compete with the HTML canonicals.
4. Every markdown document states its canonical HTML URL at the top.
5. No prices unless fetched live for that request; availability only if true; no private data.

**Verify:**
```bash
curl -s -H 'Accept: text/markdown' https://alayainsider.com/ | head -40
curl -s -H 'Accept: text/markdown' https://alayainsider.com/category/electronics | head -60
curl -s  https://alayainsider.com/ | head -5     # unchanged HTML for normal visitors
npx jest --silent                                 # still exactly the same 9 failing suites
```

---

## 9. TASK F — Indexing and discovery submissions

1. **Search Console** (`sc-domain:alayainsider.com`): submit `https://alayainsider.com/sitemap.xml`,
   then request indexing for `/`, `/categories`, three department pages, two product pages.
   Record submission timestamps and any coverage errors after 48 h.
2. **Bing Webmaster Tools**: same sitemap; enable IndexNow.
3. **IndexNow** (one POST per changed URL set):
   ```bash
   curl -s -X POST https://api.indexnow.org/indexnow -H 'Content-Type: application/json' \
     -d '{"host":"alayainsider.com","key":"<key>","keyLocation":"https://alayainsider.com/<key>.txt","urlList":["https://alayainsider.com/","https://alayainsider.com/categories"]}'
   ```
   Requires the key file at the site root — add it under `public/<key>.txt`.
4. **AI-visibility re-scan**: rerun whatever tool produced the 56/100 baseline and record **every**
   check with its before/after value. The three that should now move: structured data, `llms.txt`,
   content signals. If the tool still reports "llms.txt not served", capture the exact URL it fetched
   and the response it got — that discrepancy is itself a finding.

---

## 10. THINGS THE OWNER MUST DECIDE (do not decide for him)

1. **`ai-train` policy** — currently `no`. One word in `src/app/robots.txt/route.ts`. Ask; do not flip.
2. **Social profiles** — `social_instagram|twitter|pinterest|youtube` are empty in Admin → Settings.
   Fill them and `sameAs` reappears automatically. Do not invent handles.
3. **Logo asset** — upload `public/images/logo.png` (≥112×112, square, transparent) and point
   `organizationNode()` at it instead of the favicon.
4. **Product `Offer`** — whether to publish a live price as structured data. Do not enable it without
   an explicit yes.
5. **Banner downsize** (Task C1) — it rewrites 436 committed files. Get a yes before running it.

---

## 11. REQUIRED REPORT FORMAT

Return one report file, `AI-VISIBILITY-RESULT-<date>.md`, with these sections. Every claim needs the
command or URL that produced it.

1. **Deploy state** — commit on the host, build-marker sha, `panel-build` chip value, timestamp.
2. **Dashboard error** — classification, evidence line, fix (or why no fix is warranted).
3. **Performance, measured** — table: page × strategy × score × LCP × INP/TBT × CLS × TTFB × bytes.
   Before (76/89) vs after. LCP element named. Lab vs field separated.
4. **Structured data** — per URL: types detected, errors, warnings. Screenshot/JSON evidence.
5. **Agent surfaces** — `/robots.txt` body, `/llms.txt` first 30 lines, markdown negotiation result.
6. **AI visibility re-scan** — per check, before → after.
7. **Changes made** — file, what, why, how verified, and the rollback command for each.
8. **Gates** — tsc, lint (must be 0 errors / 23 warnings), build, jest (must still be the same 9).
9. **What you could not measure or verify** — be explicit. "Not measured" is an acceptable answer;
   an invented number is not.

---

## 12. ACCEPTANCE CHECKLIST

- [ ] Host serves `0d14522` (build-marker) and the `panel-build` chip agrees.
- [ ] `https://alayainsider.com/robots.txt` contains the `Content-Signal` line and the original rules.
- [ ] `https://alayainsider.com/llms.txt` is 200, `text/plain`, 15 markdown department links, no admin/api.
- [ ] Every URL in §7 D3 reports the expected types, 0 errors in the Rich Results Test.
- [ ] Markdown negotiation works and normal browsers still get HTML.
- [ ] Performance numbers are measured, dated, and separated into lab and field.
- [ ] `npx jest` still shows exactly the same 9 pre-existing failing suites.
- [ ] No visual change to the storefront: no copy, layout, colour, type or spacing altered.
- [ ] No secret, key or token appears anywhere in the report or the logs.
- [ ] Every change has a stated rollback.
