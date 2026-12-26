# ALAYA INSIDER — SEO audit and implementation, partial

**Status: in progress, not a completed site audit.** This includes a bounded public HTTP crawl and sampled source review, not a complete site or browser audit. The changes below are local branch changes, not deployed. The accompanying workbook is a taxonomy worklist plus 26 sourced US/India marketplace-language samples, not a completed researched keyword map. No search volumes, ranking or performance improvements are asserted.

## Evidence and coverage

Live pages sampled via the page-fetching tool: homepage, robots.txt, sitemap.xml, /products, /category/fashion, /category/electronics, /category/fashion/women-s-wardrobe/dresses-one-pieces, /collections, /collections/quiet-luxury, /brand/klosia, the KLOSIA product, /journal, /journal/best-kitchen-essentials-2024, /journal/aesop-skincare-review, /about and /affiliate-disclosure. This is not a representative or exhaustive per-URL crawl. The page-fetching tool returns extracted content, not a full record of raw response headers or browser behaviour; apparent HTML/encoding defects require source/served-byte confirmation. The later bounded crawl results below supersede the initial lack of per-URL HTTP data. Image loading, schema eligibility and browser behavior remain unverified.

The live version endpoint reported 786 total products, 103 published products, 453 categories, three collections and zero collection-product associations; those are endpoint counts, not crawl counts. It reported deployed SHA `5f501aebe6b040cdbc3021af3879684861e58c5a`, external SQLite with recovery OK and a verified off-host DB snapshot. It reported a server timestamp of 2026-12-09 even though the session date is 2026-11-19: reconcile host clock before relying on snapshot freshness or dates. The verified backup was reported before the latest content write; it is not proof of a current full backup and does not include media. A fresh production backup was attempted using the protected production-db-guard workflow (run 48229312365), but failed at the environment-secrets-present check before host access. The particular missing names could not be retrieved because GitHub log download failed. No production database or media changes were made.

The local branch HEAD `f542224` is an ancestor of the fetched production main SHA. Code rollback after an eventual release is by reverting the relevant merged PR through the normal main deployment workflow; database restoration is a separate last resort, requires a fresh verified snapshot, and must not overwrite later writes. See `docs/OFFSITE-BACKUP.md` and the predeploy backup gate. This work has not run a restore drill or verified a complete media backup.

## Priorities and observed issues

| Priority | Finding and scope actually established | Status |
|---|---|---|
| P0 | KLOSIA product page contains `?719` price text, other malformed characters, detailed buying claims and potentially conflicting specifications. The fetched Amazon page for a similarly named teal set lists viscose, V-neck, calf length and Chanderi cotton, but variant identifiers and the exact affiliate destination have not been reconciled. A third-party page is not sufficient proof for every field or image. | Unresolved; preserve data. Verify exact ASIN/variant, copy provenance, imagery and current destination before editing. Do not auto-repair unknown bytes or assert price. |
| P1 | The three active public collections have zero associations according to the version endpoint and all three appear empty on the collections listing; sampled quiet-luxury detail renders an empty state. Existing sitemap excludes collections with no published, nondeleted product, but detail metadata lacks noindex. | Local change: add `noindex, follow` while no live member exists, automatically removing it on publication. Test covers draft/deleted/live transitions. Not deployed or independently re-crawled. |
| P1 | Category template states “Prices and availability on Amazon” regardless of merchant; live fashion-related content includes ChicMe. | Local change: retailer-neutral text. Test checks rendered populated category. Not deployed. |
| P1 | Product schema can emit an Offer from a stored positive price even though price display is disabled and price/currency freshness is not established. This is a code-path risk; live occurrence count is unknown. | Local change: omit offers and rating claims pending a current, visible, reliable source. This may reduce Product rich-result eligibility; it is not a ranking claim. See Google's [structured-data guidelines](https://developers.google.com/search/docs/appearance/structured-data/sd-policies) and [Product snippet requirements](https://developers.google.com/search/docs/appearance/structured-data/product-snippet). Not deployed. |
| P2 | Collection cards count all associations even if the underlying product is draft/deleted, unlike the visible grid. | Local change: count published, nondeleted members in index and homepage queries. Test covers index cards; homepage query changed identically. Not deployed. |
| P2 | Category parent links use flat parent slugs, adding redirect hops for deeper hierarchies. | Local change: use the resolved canonical path segments in visible breadcrumbs, breadcrumb JSON-LD and empty-state parent link. Depth-three render test passed; live redirects not measured. Not deployed. |
| P1 | Product names visibly contain replacement characters on multiple cards, including Nermosa, GoSriKi and Klosia. Sample indicates more than one affected product, not the site-wide count. | Unresolved; check raw UTF-8/database bytes and authoritative source before corrections. |
| P1 | Sampled kitchen and Aesop journal pages appear thin, and their claims require evidence of the described research/testing. Markdown extraction is not proof of complete rendered content. | Unresolved; inspect original body, referenced products, editorial records and rendered page; rewrite substantively only when evidence exists, preserving URLs and dates. |
| P2 | Source search found no `affiliate_outbound_click` event; click beacons and a consent-gated GA loader existed. | Local change: send one minimal event from the existing click transport only with granted consent and a loaded gtag, excluding URLs and arbitrary identifiers. Unit tests cover consent, failure and beacon continuity. GA4 delivery/DebugView and real-browser consent not verified; not deployed. |
| P1 | Two comparison links on the live index led to extracted pages with no comparison content; actual live-member count is not yet independently established. The source promotes all published comparisons even when fewer than two members remain live. | Local change: detail metadata is noindex below two distinct, capped, live members; index hides them, detail explains the empty state and sitemap uses the same ID/liveness rule. No URLs or data removed. |
| P1 | Product detail page said “Direct from” a marketplace, which is not evidence the marketplace is the seller; the named store could also disagree with the visitor's selected destination. | Local change: retailer-neutral language; actual CTA names remain destination-specific. |
| P2 | Some product full descriptions render literal paragraph tags as text. | Local change: sanitize HTML-formatted legacy descriptions and convert to plain readable text while leaving plain-text descriptions unchanged. It does not verify the claims in that copy. |
| P2 | Homepage search repetition, unfinished labels, image authenticity/rights, regional affiliate destinations, trust and accessibility need systematic review. | Not fully investigated. |

## Implemented patch and verification

Files: `src/app/(public)/collections/[slug]/page.tsx`, `src/app/(public)/collections/(index)/page.tsx`, `src/app/(public)/page.tsx`, `src/app/(public)/category/[...slug]/page.tsx`, `src/lib/product-schema.ts`, `src/lib/__tests__/product-schema.test.ts`, `src/lib/__tests__/seo-collection-indexability.test.ts`, and `src/lib/__tests__/unit-ah-x6-sitemap-depth.guard.test.ts`. Additional files cover comparison liveness/indexability, product seller wording, product HTML-to-text conversion and consent-gated GA4 events. No schema migrations, redirects, DB writes, affiliate destinations or tracking parameters were changed. Empty collection URLs stay accessible, and the sitemap predicate is unchanged.

Local checks: TypeScript `npx tsc --noEmit` passed; targeted ESLint on changed files passed; focused Jest command `npx jest --runInBand seo-collection-indexability product-schema unit-ah-x6-sitemap-depth unit-lookbook unit-soft-404 unit-as1-taxonomy-adoption unit-x-vocabulary --silent` passed 8 suites / 90 tests. An additional `npx jest --runInBand product-description-claims unit-u-description-tiers sanitize-editorial-html --silent` passed 3 suites / 29 tests. `git diff --check` passed. Full CI, a clean production build, browser-rendered validation, Google Rich Results Test and production verification have **not** been run for this patch. No release or production rollback was performed. Run full CI and staging/served-byte tests, obtain a current verifiable backup and deploy through a PR only after gates pass; verify version, noindex flip, canonical links, retailer wording, schema, navigation and unchanged catalogue counts after release.

## Additional local verification

`npx jest --runInBand seo-comparison-liveness compare-user-choice product-details store-names-the-brand affiliate-analytics task18-click-durability unit-ah-x6-sitemap-depth unit-json-lists --silent`: 8 suites and 74 tests passed. TypeScript and targeted ESLint passed for changed source and tests. A read-only sitemap and public-page crawler completed; aggregate results are documented below. The workspace could not download GitHub artifact storage directly, so a GitHub Actions summary job analyzed the artifact in place. Detailed CSVs remain attached to the crawl run.

## Performance, accessibility, indexing and analytics

No field Core Web Vitals, Lighthouse lab runs, actual image byte/viewport measurements, keyboard/screen-reader or mobile-browser checks, Search Console coverage, organic traffic or conversions were obtained. There is no before/after numerical performance report yet. Search Console and Google Analytics connectors are unsupported in this session; property-level exports or authorized access and actual browser instrumentation are needed. No sitemap was submitted, no indexing request was made, and no hreflang was added. Consent must remain intact during analytics work. The existing disclosure is visible in sampled pages, but placement and marketplace compliance need a full CTA-by-CTA review.

## Keyword and content work

`keyword-worklist-DRAFT.xlsx` carries the 451 rows in the owner taxonomy seed (15 departments, 103 categories, 333 subcategories) and preserves seed keyword ideas and reference URLs. A separate tab now contains 26 cited US/India marketplace-language examples spanning 13 topic groups; these are qualitative phrases, not demand or ranking measurements. Most taxonomy rows remain unresearched hypotheses. The US/India keyword, intent, live indexability, priority and evidence columns are deliberately blank. Seed paths can differ from the actual live taxonomy; verify before use. Research demand and intent separately for each country using dated Search Console and a reputable keyword source; avoid mass-producing duplicate or empty pages.

## 30 / 60 / 90-day plan (weekly; contingent on access)

**Days 1–30:** Week 1: inventory sitemap and internally linked public URLs with status, robots, canonical, headings, title/description, links/images and schema; verify backup and media coverage. Week 2: resolve product encoding, KLOSIA source/variant and stale claim queue; test existing fixes and release only through green CI. Week 3: inspect journal bodies and editorial evidence, repair genuinely useful content and disclosure accuracy. Week 4: obtain GSC/GA4 exports, validate consent-aware outbound event and establish measured baselines by market/device.

**Days 31–60:** Weeks 5–6: complete US and India keyword research for populated departments and actual landing pages, recording sources and intent; fill workbook without invented volume. Weeks 7–8: implement researched metadata and useful category copy, audit marketplace link destinations, measure lab accessibility and performance, re-test schema and indexing.

**Days 61–90:** Weeks 9–10: expand only evidenced editorial guides and internal links for live inventory; review conversion paths and data quality. Weeks 11–12: re-crawl and compare like-for-like performance, Search Console coverage and GA4 event quality; prioritize unresolved defects, refresh documented findings and run a rollback/restore drill in isolation. Results are not guaranteed.


## Audit completion update — 2026-12-09

This section corrects/extends the earlier partial report after reviewing the existing repository performance audit, the draft workbook, current PR checks and the read-only crawl workflow.

### Existing performance evidence found

The earlier statement that no historical performance measurements were available was incomplete. `docs/PERF-AUDIT.md` records an owner-provided PageSpeed Insights mobile run dated 2026-11-26 17:02:19:

- Performance score: 74
- LCP: 5.8 s (above the 2.5 s good threshold)
- FCP: 1.7 s
- CLS: 0
- TBT: 60 ms

The same document records local production-build image delivery results, not a fresh live-site measurement: homepage referenced image bytes 12,896,929 B to 1,145,278 B; homepage banner 472,310 B to 16,682 B; and sampled PDP hero images from 32,602–180,287 B to 11,685–33,694 B. The report describes three-run local build medians/modelled 390 px viewport candidate selection. No live post-change PSI or CrUX result is available in this session. Re-run PSI on the production homepage, listing, category and product pages after release; report field and lab data separately.

### Keyword research workpack

The draft workbook contains 451 owner-taxonomy nodes (15 departments, 103 categories and 333 subcategories), including the seed's existing keyword ideas and URLs. A separate sheet holds 26 qualitative US/India marketplace-language examples with sources and candidate URLs. These examples are not a complete 451-node keyword map, measured search demand, or a confirmed SERP opportunity analysis. The US/India keyword and intent columns in the taxonomy sheet remain blank. Suggested URLs are unverified, and must not be treated as live or canonical without checking inventory and routes. The issue register and 12-week plan are in this report; no separate source index or completed keyword workpack has been produced. No volumes, difficulty, rankings or traffic estimates are claimed.

### Security and checks

The first Semgrep run flagged the crawl script's use of Python's standard XML parser. The crawler now uses `defusedxml==0.7.1` for sitemap parsing, installed as a pinned workflow dependency. Semgrep passed on commit `857d6fb86a1e8464df30677098db25a452aa9482`. A later branch head is under CI; at the last recorded check, lint, type check, dependency audits, CSV import regression tests and production build had passed, while the full Jest regression suite was still running. The latest full CI result must be checked before any merge.

### Current outstanding work / access gates

- Public URL crawl: see the bounded HTTP crawl results below. Further URL-by-URL triage, internal-link review, real image loading, schema eligibility and browser/mobile accessibility remain open.
- Production backup gate: the backup workflow failed before attempting SSH because required environment secrets were not configured/present. Do not bypass this. Owner/maintainer must restore the proper secrets and verify database plus media backups/restore path.
- Search Console: no property access or exports; indexing coverage, queries, impressions, clicks, country/device split and CrUX report remain unverified.
- GA4: outbound event code is on the PR branch and unit-tested for consent handling; actual DebugView/Realtime receipt and conversion configuration are not verified.
- KLOSIA and encoding corruption: exact market-specific ASIN/SKU, variant and authoritative product data/image source are still required. Do not edit product facts or destination links until reconciled.
- Legal: prior AdSense audit reports policy wording that may conflict with the AdSense/analytics implementation; owner/legal approval is required before changing pinned legal policy copy.
- Production: PR #297 remains open. No merge, deployment, production database write, affiliate URL change or product content change was performed.

### Recommended release gate

Do not merge PR #297 until: (1) current CI and Semgrep checks pass, (2) remaining crawl findings and URL-level artifact are reviewed, (3) exact URL/canonical/indexability behaviour is tested against a production-like build, (4) the production database/media backup gate is green and a restore path is verified, and (5) the owner explicitly approves the production release. Then verify live meta robots, category copy, breadcrumbs, collection counts, schema, affiliate click behaviour and untouched catalogue totals.

## Bounded public crawl — completed; URL-level follow-up remains

Read-only GitHub Actions [crawl 48229826779](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/actions/runs/48229826779), on crawler commit `f25456a`, completed in 511 seconds. [Summary job 48231128618](https://github.com/giri843136-cmd/Alaya-Insider-from-scratch/actions/runs/48231128618) read its artifact on a GitHub runner because the sandbox could not reach GitHub's artifact storage. The full `pages.csv`, `internal-links.csv`, `summary.json` and robots-blocked list remain in that crawl's time-limited artifact.

- One sitemap read, 158 sitemap URLs, 599 initial sitemap/taxonomy seeds; 790 URLs attempted, queue exhausted below the 1,200 cap; 789 final HTTP 200 responses, one 404, no request errors or body truncations. The 404 was a suggested taxonomy seed (`/category/toys-games/soft-toys-collectible-play/collectible-figures-miniatures`), not proof it is an existing broken internal link.
- All 158 sitemap URLs were attempted and finished at HTTP 200; none redirected or carried a detected noindex directive. Across all attempted URLs, 103 followed at least one redirect.
- Among 789 final HTML 200 responses: zero missing titles, zero missing or multiple canonicals, zero missing or multiple H1s, zero JSON-LD parse errors, and zero image tags with a missing alt attribute. These are parser checks, not quality, accessibility, crawlability or rich-result eligibility validation. Empty/decorative alt values were not assessed as failures.
- Five responses lacked a meta description: affiliate disclosure, Aesop journal review, privacy policy, terms and cookie policy; four of these were in the sitemap (all except cookie policy). Editorial evidence is still required before creating a description for the review.
- 542 of the 789 HTML responses contained a noindex directive; 247 did not. Counts are per attempted URL, not unique final page; 208 shared a title with another response, and four of the non-noindex responses had a duplicate title. Redirected aliases may inflate counts, so inspect actual canonical targets before deciding this is a defect.
- 41 HTML responses contained at least one Unicode replacement character in extracted text; none had one in the HTML title. Shared navigation and repeated cards can spread the same corrupt product across many pages. These are page-response counts, **not** 41 unique corrupt products. Investigate source bytes and exact product provenance before changing data.

Scope excludes query URLs, admin, APIs, outbound and image downloads. Robots was checked for seeds and redirect hops; the crawler does not execute JavaScript, authenticate, test external links, access Search Console or validate image rights, speed, accessibility or schema semantics. Empty queue covers only this seed/link scope, not every possible site URL. The GitHub run's timestamp disagrees with the session date and should not establish content or backup freshness.

Full CI on code SHA `9f3a2367279f660ab6180ce3d3b62fef056725ff` passed, as did its Semgrep check. Subsequent changes to the crawl summary tooling and this report require checks on the current PR head; do not infer that those newer checks passed. Production safety gates remain outstanding.


## Technical indexability repair — 2026-12-26 (pending deployment)

Read-only live checks found:

- Root sitemap: HTTP 200, 58,285 entries, two shards. First shard: 45,000 URLs and 10,087,264 bytes. Second: 13,285 URLs and 2,903,335 bytes. The existing audit crawl capped every response at 5 MB, silently excluding the first shard from its URL inventory. The preservation observer also parsed only the root urlset and returned no entries if it encountered a sitemap index.
- The corrected read-only sitemap reader enumerated all 58,285 URLs, including 56,954 product URLs, with no map retrieval or parse errors. These are public sitemap counts, not a Search Console index-coverage report.
- Live /products and /products?page=2 both returned HTTP 200 and 48 distinct product links per page, yet both declared the first page as canonical with identical titles. Search/filter pages had no noindex instruction; very large page numbers returned the last page under different URLs.
- Three sampled imported Tata CLiQ product pages emitted their own local canonical, consistent with the current setting. Existing explicit editorial overrides are preserved, but a non-self-canonical product is now excluded from the sitemap; products themselves are not unpublished or changed.

Changes in this patch: root-scope sitemap shard URLs via a Next.js rewrite with legacy URLs retained; stricter shard parsing and shared shard size; consistent sitemap and product-page canonical decisions without per-product settings queries; deterministic product ordering; a bounded safe reader for sitemap indexes (separate 50 MiB sitemap and 5 MB HTML caps); round-robin, stable-sampled URL families so large brand inventories do not consume the whole SEO audit budget; canonical mismatch reporting; and per-page, self-referencing clean catalogue metadata with noindex for arbitrary search/filter/sort aliases. Existing product page and retailer canonical settings remain authoritative. No production catalogue, affiliate URLs, pricing, metadata fields in storage, or hosting configuration changed.

Sources: [Google sitemap guidance](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [Google canonicalization](https://developers.google.com/search/docs/crawling-indexing/consolidate-duplicate-urls), and [Google ecommerce pagination](https://developers.google.com/search/docs/specialty/ecommerce/pagination-and-incremental-page-loading).

Local verification: Python 4 regression tests, Jest 5 targeted suites/44 tests, TypeScript, changed-file ESLint, and installed Next rewrite-pattern matcher passed. Full CI, deployment and Google Search Console coverage need separate confirmation. No ranking or revenue uplift is claimed. Remaining growth work: confirm which sitemap URLs Google has indexed, identify genuine high-intent search queries per market, remove or enrich thin supplier-only copy with source-backed unique editorial value and measure Core Web Vitals and consented affiliate conversions by landing page.
