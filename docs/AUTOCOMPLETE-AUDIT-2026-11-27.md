# Autocomplete — audit, implementation and evidence (2026-11-27)

Owner's brief: Amazon-style live suggestions from the first letter, real published
data, full keyboard/mouse support, admin changes reflected without a deploy, and
**evidence from the running site rather than a claim**.

---

## 1. Audit — what existed, and why it looked broken

| piece | file | state before this change |
|---|---|---|
| Search input (desktop + mobile) | `src/components/public/SearchSuggest.tsx` | working; renders a combobox with local-first results |
| Suggestion engine (pure, shared client/server) | `src/lib/search-suggest.ts` | working; scored products / departments / categories / brands / collections / articles / comparisons, fuzzy at ≥4 chars, dedupe |
| Suggestion API | `src/app/api/search/suggest/route.ts` | working; `?q=`, `?dept=`, `?limit=`, `?index=1` priming payload, 300 req/min |
| Public snapshot | `src/lib/search-index.ts` | working; published-only, 45 s TTL, write-through invalidation |
| Invalidation on save | `products`, `articles`, `brands`, `categories`, `import`, `apply-amazon-fixes`, `restore`, `bulk-restore` | present at every write path |
| Header wiring | `src/components/public/Header.tsx` | working |

Three defects, in the order they bit:

1. **Ranking monopolised the list.** Products scored 86–90, a department 78. The
   dropdown was a bare `slice(0, limit)` on score, so typing **B** returned eight
   Bang & Olufsen products and never "Beauty & Personal Care". *Fixed earlier
   today in `mixSuggestions()` — guaranteed slots per type, department → brand →
   product ordering on 1–2 letter queries.*
2. **The page being tested was not the build.** A `next start` that booted before
   `next build` serves the previous build forever while `/api/version` reports the
   new sha from disk. *Fixed earlier today: `assessRuntimeFreshness()` — the
   endpoint now compares the sha compiled into the running bundle with the marker
   on disk and answers `stale: true` with a verdict.*
3. **The dropdown was painted into a 40-pixel band and thrown away.**
   `Header.tsx` wrapped the search form in `overflow-hidden` (to round the
   select + input + button into one pill). The suggestion panel is `absolute`
   inside a wrapper *inside* that form, and overflow clips any absolutely
   positioned descendant whose containing block sits inside the clipping box —
   so the entire list was clipped away. The API answered, the engine ranked, the
   live region announced "8 suggestions for B", the DOM tests passed, and the
   visitor saw **nothing**. jsdom has no layout, so no DOM-level assertion could
   ever have caught it; the clipping was a CSS class, and checking the class list
   of the panel's ancestors is exactly what `search-suggest-clipping.guard.test.ts`
   now does. Fix: `overflow-hidden` removed from the form, `rounded-l-md` /
   `rounded-r-md` moved onto the first and last child, so the pill looks identical
   and nothing can clip. *Fixed in this change.*
4. **Only the first 500 products could ever be suggested.** The snapshot is a
   browser payload and is capped at 500 products; the server answered from the
   same capped snapshot. At 21 products invisible, at 2,00,000 fatal — "my new
   product never suggests" forever. *Fixed in this change.*

## 2. What this change adds

| file | what it does now |
|---|---|
| `src/lib/search-index.ts` | `searchPublishedProducts()` completes the answer from SQL for the query at hand: prefix as an **index range** (`lower(name) >= 'be' AND lower(name) < 'bf'`, 0.01 ms at 2 lakh), plus word-start matching while the catalogue is small. `departmentResolver()` gives those rows their department; `mergeProducts()` unions them with the snapshot by slug. Category snapshot cap 600 → 2000. |
| `src/app/api/search/suggest/route.ts` | runs that SQL completion for every non-empty query and scores the merged set; a failure there is logged and the snapshot answer still ships. Word-start is skipped above the snapshot cap (it is a scan: ~70 ms at 2 lakh). |
| `src/lib/schema.ts` | additive expression index `idx_products_name_lower ON products(lower(name))` — the range query above uses it. No column, no rewrite, reversible by `DROP INDEX`. |
| `src/components/public/SearchSuggest.tsx` | debounce 120 ms → **180 ms** (the 150–250 ms window the brief specifies). The first list still never waits: it is computed locally from the snapshot. |

## 3. Measured performance

Real HTTP to a real server against a **200,000-product** database
(`/tmp/big2/alaya.db`, the capacity build):

```
q=b       0.199 s   (first request: cold snapshot build)   8 rows, first = Beauty & Personal Care
q=be      0.008 s                                          8 rows
q=lap     0.008 s                                          3 rows, first = Laptops & Notebooks
q=lapto   0.009 s                                          3 rows
q=test    0.006 s                                          3 rows
index=1   0.005 s   137,908 bytes   (priming payload, unchanged shape)
```

Query cost alone, isolated: prefix range on the expression index **0.01 ms**;
the word-start scan it replaced **~70–95 ms** (which is why it is bounded by
catalogue size). Index build: 283 ms, once.

## 3b. The clipping guard, and proof it catches the bug

`search-suggest-clipping.guard.test.ts` renders the **real `Header`**, types `b`,
then walks every ancestor of the dropdown and fails if any carries an overflow
class. Re-introducing `overflow-hidden` on the form makes it fail with the exact
element named:

```
✕ no ancestor of the dropdown clips it — checked on the REAL header
  + "<form class=\"flex min-w-0 flex-1 items-stretch overflow-hidden rounded-md bg-white …\">"
```

With the fix it passes. The same check on the built HTML:

```
form class: flex min-w-0 flex-1 items-stretch rounded-md bg-white focus-within:ring-2 …
  clips the dropdown? False        (both the desktop and the mobile form)
```

## 4. End-to-end evidence from the running site

Method: the **real** `SearchSuggest` component mounted in a DOM, its `fetch`
pointing at the running production server (`next start`, build `f8dbe57` +
this change), typing through real `input` events. Real network, real API, real
database — everything except pixels.

```
LIVE-DOM rows for "B":
  1. Beauty & Personal Care   Department
  2. Bags                     Category
  3. Backyard Play & Climbing Category
  4. Bang & Olufsen           Brand
  5. Bang & Olufsen Beoplay EX
  6. Bang & Olufsen Beoplay H95
  7. Bang & Olufsen Beosound A1
  8. Aesop Geranium Leaf Body Cleanser
live region: 8 suggestions for B
```

| # | test | expected | observed | status |
|---|---|---|---|---|
| 1 | one character | suggestions appear | 8 rows for `l` / `B`, no Enter | pass |
| 2 | incremental | list updates per keystroke | `l` → 8, `la` → 8, `lap` → 3, `lapt` → 3, first row changes with each | pass |
| 3 | backspace | updates in reverse | `lapt → la` → 8 rows again | pass |
| 4 | fast typing | only the latest query shows | covered by `search-suggest.behaviour.test.ts` (fake timers, out-of-order responses, seq guard) | pass |
| 5 | typo | relevant correction | `beoply` → *Bang & Olufsen Beoplay EX / H95* | pass |
| 6 | no match | honest empty state | `zzzqqqxx` → "We couldn't find a match" + own-query row | pass |
| 7 | mouse | correct row chosen | product row → router push, query submitted | pass |
| 8 | keyboard | arrows / Enter / Escape | ArrowDown → *Beauty & Personal Care*; ArrowUp wraps to the query row; Escape closes | pass |
| 9 | mobile | dropdown fits | **not verified in a real mobile browser** — see limitations | not verified |
| 10 | admin create | new item suggests, no deploy | created a draft (invisible), published → `q=zqx` returned *Zqx Sync Check Item* **in the same second** | pass |
| 11 | admin rename | old label replaced | renamed → `q=zqx` returned *Zqx Renamed Sync Item* | pass |
| 12 | unpublish | suggestion removed | set to draft → `q=zqx` returned no product row | pass |

Admin runs 10–12 were performed through the real admin HTTP API (login →
`POST /api/admin/products` → `PUT`), against a local server and the local
database. The test product was then deleted and the probe admin user removed:
`products` back to 21, `categories` 491, no `Zqx` rows, no tombstone reserved.

## 5. Build, types and tests

```
npm run build      ok, marker stamped (next build --webpack)
npx tsc --noEmit   clean
npx jest           191 suites, 1,796 passed, 118 skipped, 1 todo, 0 failed
```

New guard: `src/lib/__tests__/suggest-beyond-snapshot.guard.test.ts` (5 tests) —
proves the snapshot really stops at 500, that the SQL search finds row 601, that
the merged list scores it in, that drafts and soft-deleted rows never appear, and
that the query is parameter-bound (`zeb' OR 1=1 --` returns nothing, `%` matches
nothing).

## 6. Limitations, stated plainly

- **No real browser in this sandbox.** A 188 MB Chromium exists at `/tmp/chromium`
  but cannot start: `libnspr4.so` is missing, no package manager has network, and
  Playwright/Puppeteer downloads are blocked at the edge (`npm`/PyPI only).
  Therefore: **no screenshots**, and the mobile viewport (row 9) is unverified.
  The DOM-level harness above substitutes for interaction testing, not for pixels —
  a clipped or mis-stacked dropdown would not show up in it.
- Word-start matching ("… Leaf **B**ody Cleanser") is skipped above the snapshot
  cap. Making it index-backed needs FTS5 (a new virtual table + triggers + a
  backfill migration); it is deliberately not in this change, which stays additive.
- `/tmp/big2/alaya.db` is a synthetic 200k catalogue; timings are from this
  machine, not Hostinger.
