# Logical audit — 2026-12-01

Owner: **“buddy do a deep auditing and use all types of logical questions and make
sure my website passes all questions.”**

This is the answer, with evidence. Every question below is asked by a script, so
it can be asked again tomorrow without me:

```bash
node scripts/logical-audit.mjs                        # against production
node scripts/logical-audit.mjs http://127.0.0.1:3400 --db data/alaya.db --cookie jar.txt
```

Exit code 0 = every question passed. `SKIP` is never counted as a pass, and
`KNOW` is an upstream framework defect that is recorded, not scored (see §4).

---

## 1. How it was run

| | |
| --- | --- |
| Build | production build of `130ccaf` (+ this PR), `next start` on port 3400 |
| Database | a copy of the live catalogue (`data/alaya.db`): 21 published products, 453 categories, 47 brands, 6 menus |
| Sites | 87 questions in 15 groups, plus the repository's 2,500+ unit tests |
| Not used | nothing is inferred from a screenshot; every verdict below is an HTTP status, a header, a byte in the HTML, or a row in SQLite |

**Result: 87 questions · 87 pass · 0 fail · 0 known upstream · 0 skip.**

---

## 2. The questions and the answers

### A. The front door
| # | Question | Answer |
| --- | --- | --- |
| A1 | Homepage answers 200 with real HTML | 200, 350 KB |
| A2 | One `<h1>`, a title and a description | yes, h1=1, description 100 chars |
| A3 | No “undefined”, “NaN” or “[object Object]” on 8 page types | clean |
| A4 | Trailing slashes do not 404/500 | 3/3 redirect or serve |
| A5 | An unknown path is a real 404 **and** noindex | 404 + noindex |
| A6 | Every 404 shape carries readable HTML without JavaScript | 7/7 shapes: 404, noindex, real page — see §4 |
| A7 | An unknown product slug is 404, not 500 | 404 |

### B. Product pages (all 21 published)
| # | Question | Answer |
| --- | --- | --- |
| B1 | Every published product page is 200 | 21/21 |
| B2 | Each page names its own product | 12/12 |
| B3 | Exactly one canonical, pointing at itself | 8/8 |
| B4 | Structured data parses and contains a `Product` | 6/6 |
| B5 | No raw id, `null` or empty label on the page | clean |
| B6 | Every image the page asks for is served | 16/16 |

### C. The department → category tree
| # | Question | Answer |
| --- | --- | --- |
| C1 | Every department page is 200 | 15/15 |
| C2 | Every nested category page is 200 at its full path | 25/25 |
| C3 | The parked anchor is not a page and not in the nav | 404 |
| C4 | No breadcrumb ever shows the parked anchor | clean |
| C5 | Every brand page is 200 | 6/6 |

### D. Search
| # | Question | Answer |
| --- | --- | --- |
| D1 | An exact product name finds that product | yes |
| D2 | An empty query is a page, not an error | 200 |
| D3 | A query matched by nothing shows a real empty state | yes |
| D4 | `'; DROP TABLE products; --` is handled, not executed | 200, catalogue intact |
| D5 | `<img src=x onerror=…>` is escaped, never echoed | 200, escaped |
| D6 | Suggest returns JSON, and nothing for an empty term | 200/200 |

### E. Listing and filters
| # | Question | Answer |
| --- | --- | --- |
| E1 | The catalogue lists and paginates | 40 product links |
| E2 | A page past the end clamps to the last page | 200 |
| E3 | `page=-5`, `page=abc`, `sort=DROP` fall back | 4/4 200 |
| E4 | Brand filter narrows; unknown brand does not explode | 200/200 |
| E5 | Category filter and unknown category | 200/200 |
| E6 | Junk price/rating filters | 4/4 200 |

### F. APIs
| # | Question | Answer |
| --- | --- | --- |
| F1 | `/api/products` returns a stable JSON shape | 3 rows |
| F2 | `limit=100000` is clamped | 21 rows |
| F3 | Unknown product id is a JSON 404 | yes |
| F4 | A malformed id is refused | 404 |
| F5 | `/api/categories` has no parked anchor | **fixed in this PR** |
| F6 | Compare handles 3 real / 2 fake / no slugs | 200/200/200 |
| F7 | Every admin API refuses an anonymous caller | 46/46 routes |
| F8 | `/api/version` reports sha and warnings | sha `130ccaf` |
| F9 | `/api/system-health` does not leak secrets | gated 401 |
| F10 | A write to a read-only route | 401, never 500 |
| F11 | Contact refuses an empty body politely | 400 |

### G. The admin (signed in)
| # | Question | Answer |
| --- | --- | --- |
| G1 | Closed to a visitor without a session | 302 → login |
| G2–G8 | Dashboard, products, taxonomy, import, art, collections, health render | 7/7 200 |
| G9 | Products list says “Department / Category”, not the raw column | yes |
| G10 | Every admin screen answers 200 | 23/23 |

### H. Machine surfaces
| # | Question | Answer |
| --- | --- | --- |
| H1 | robots.txt allows the shop and names the sitemap | yes |
| H2 | Sitemap is valid XML of absolute URLs | 49 URLs, 0 relative |
| H3 | Every sitemap URL is 200 | 49/49 |
| H4 | Every `lastmod` is a real date | all parse |
| H5 | llms.txt and the web manifest | 200, 3.5 KB |
| H6 | Hardening headers, no `X-Powered-By` | nosniff + frame/CSP, header absent |
| H7 | A 404 is a 404 to a crawler | yes |

### I. The data itself
| # | Question | Answer |
| --- | --- | --- |
| I1 | Product slugs are unique | no duplicates |
| I2 | No published product points at a missing category | all resolve |
| I3 | No orphan categories | tree is whole |
| I4 | No product filed under the parked anchor | none |
| I5 | Each pair sits in one of the two shapes the editor knows | 13 present, 7 legacy (preserved verbatim) |
| I6 | No dangling brand ids | none |
| I7 | Nav menu links all resolve | 13/13 |
| I8 | Sitemap and catalogue agree on what is published | 21/21 |

### J. Pages that must not be indexed
| # | Question | Answer |
| --- | --- | --- |
| J1 | Search results are `noindex, follow` | **fixed in this PR** |
| J2 | Saved list is noindex | yes |
| J3 | Published comparisons index is indexable | yes |
| J4 | A `?slugs=` board is `noindex, follow` | **fixed in this PR** |

### K. The words, on every public surface
| # | Question | Answer |
| --- | --- | --- |
| K1 | Level 1 is called a Department | **fixed in this PR** |
| K2 | The public categories API shows departments only | 15 roots, anchor absent |

### L. The money path
| # | Question | Answer |
| --- | --- | --- |
| L1 | Every published product has an http(s) outbound link | 21/21 |
| L2 | Every published product has a picture | 21/21 |

### M. Links and metadata
| # | Question | Answer |
| --- | --- | --- |
| M1 | Every internal link reachable from the homepage resolves | 60 pages, 250 links, 0 broken |
| M2 | No two sampled pages share a title | 14 distinct |
| M3 | Every sampled page has a meta description | 10/10 |
| M4 | Every image on a product page has `alt` | 16/16 |

### O. Things that are not published yet
| # | Question | Answer |
| --- | --- | --- |
| O1 | A draft article cannot be read by whoever knows its slug | 404 — **fixed in this PR** |
| O2 | A draft comparison cannot be read by whoever knows its slug | 404 — **fixed in this PR** |
| O3 | An unpublished or deleted product cannot be read | 404 |

### N. Doors that must stay shut
| # | Question | Answer |
| --- | --- | --- |
| N1 | Cron endpoints refuse a caller without the secret | 401/401 |
| N2 | `/uploads/../../etc/passwd` is not served | 404 |
| N3 | A past-the-end page clamps instead of erroring | page 2/2 |
| N4 | Empty login body → 400, no stack trace | 400 |
| N5 | A script payload to the contact form is not echoed | 201, not echoed |
| N6 | The image optimizer refuses a remote URL it was not configured for | 400 |

---

## 3. What the audit found, and what this PR changes

Seven defects, all on public surfaces, all fixed. Four were found by the first
run; three more by finishing it (the 404 page and the draft gates).

1. **`/api/categories` was serving the parked anchor.** The public projection
   returned `__parked-legacy__` — “Legacy Storage (Parked)” — and its 25 legacy
   children. The storefront never linked it and `/category/__parked-legacy__`
   correctly 404s, so the site *looked* right while the API told a different
   story. New shared predicate `withoutParkedSubtree()` (depth-independent);
   the admin projection still gets the truth, because that is where the anchor
   is managed.
2. **The departments page called level 1 “Categories”.** Inside a page whose own
   eyebrow says “Shop by department” and whose subtitle says “Every department,
   in one place”. Title, heading and breadcrumb now say **Departments**, which is
   the word the panel, the editor and the import sheet use. The URL stays
   `/categories` — it is linked, indexed and in the sitemap.
3. **Search results were indexable.** An infinite query-echo surface with thin
   content. Now `noindex, follow` — crawlers still discover the products linked
   from a results page.
4. **A shopper-built comparison board was indexable.** `/compare` holds real
   published comparisons and stays indexable; `/compare?slugs=a,b,c` is one of a
   combinatorial set and is now `noindex, follow`. It remains shareable and
   reachable — only the robots tag changed.

5. **A 404 was a blank page without JavaScript.** `notFound()` from a page
   component ships an empty `<body>` in Next 16.4.6 — right status, right
   `noindex`, nothing to read. For a public detail URL that *certainly* names
   nothing, the proxy now answers the request itself: one indexed lookup, then a
   real 404 page with the same copy, the same links and the same status
   (`src/lib/not-found-page.ts`, `src/lib/public-404.ts`,
   `src/lib/public-path-exists.ts`). Seven URL shapes are covered: product,
   brand, journal, collection, comparison, category and the legal-page catch-all.
   Anything that might still resolve — a redirect, a case variant, a flat legacy
   category URL — is left to the page, because a false 404 would break a working
   link. Legitimate redirects were re-tested after the change
   (`/category/home-kitchen/fashion` → 308, `/category/dresses` → 308).
6. **A draft article was world-readable** at its slug. The Journal index filtered
   on `status = 'published'`; the article page did not. Now it does.
7. **A draft comparison was world-readable** the same way. Now gated the same way
   the comparisons index already was.

Tests: `src/lib/__tests__/public-404.test.ts` (52 — most of them about what the
rule must *not* touch) and `src/lib/__tests__/public-surface-questions.test.ts`
(15) pin all seven; `scripts/logical-audit.mjs` asks all 87 again on demand.

---

## 4. The 404 that used to be blank

**A6 — every 404 now carries a real page, with no JavaScript.**

When a page component calls `notFound()`, Next 16.4.6 answers status 404 but ships
`<html id="__next_error__">…<body><div hidden></div></body>`: right status, right
`noindex`, and nothing for a client that never runs the bundle. Unmatched URLs
(ones that match no route at all) rendered the 404 correctly, which is why this
looked like "some 404s work and some don't".

The framework defect is open upstream — [vercel/next.js#99793](https://github.com/vercel/next.js/issues/99793),
[#100596](https://github.com/vercel/next.js/issues/100596),
[#99287](https://github.com/vercel/next.js/issues/99287), reproduced here on
16.4.6 with a four-line route. 16.5 exists only as a release candidate.

**So the proxy answers instead.** Before Next renders, a public detail URL that
*certainly* names nothing is resolved against the database — the same publication
predicates the pages use (published, not deleted, `is_active`) — and answered
with a real 404 page: same status, same `noindex`, same copy and links as
`src/app/not-found.tsx`, self-contained (no stylesheet, no script, no font
request), never cached, and it never echoes the requested URL.

Measured on a production build, all seven shapes (product, brand, journal,
collection, comparison, category, legal-page catch-all): **404 + noindex + ~360
characters of readable server HTML**, while every live page in the same run still
answers 200.

The rule is deliberately conservative: it fires only where a resource is
*provably* absent. A flat legacy category URL, a case variant, or a path the fate
table rewrites is left to the page — a wrong 404 there would break a link that
works today. That limit is what most of `public-404.test.ts` tests.

When Next ships the fix, this branch simply stops being reached: the page renders,
and the proxy's answer only ever replaces a blank one.

## 5. Checked, and deliberately left alone

| Observation | Why it stays |
| --- | --- |
| `/products?page=2` canonicalises to `/products` | deliberate and documented in the page (query variants are crawl variants); products are in the sitemap individually |
| `/products?page=999` renders the last page instead of an empty grid | deliberate contract in `products-page-data.ts`; the audit now asserts *that* |
| Some category pages are `noindex` | they have no live product in their subtree — the promotion predicate is the same one the nav and sitemap use |
| 7 products carry a legacy pair (department + a leaf whose parent is the parked anchor) | the editor preserves untouched legacy pairs verbatim; they render as `Department › Leaf`, which is the truth |
| `/admin/<unknown>` answers 200 “Loading…” to a *signed-in* user | anonymous callers are redirected to login first; the spinner is the admin shell. The 404 surface is the storefront, not the panel |
| `warnings: 1` in a local audit run | the local upload directory is not deployment-external; production reports `[]` (F8) |

---

## 6. Reproducing

```bash
npm run build
DATABASE_PATH=./data/alaya.db AUTH_SECRET=… NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3400 \
  npx next start -p 3400
curl -s -c jar.txt -H 'content-type: application/json' \
  -d '{"email":"…","password":"…"}' http://127.0.0.1:3400/api/auth/login > /dev/null
node scripts/logical-audit.mjs http://127.0.0.1:3400 --db data/alaya.db --cookie jar.txt
```

The script writes `data/logs/logical-audit.json` (every question, its verdict and
its evidence) so a later run can be diffed against this one.
