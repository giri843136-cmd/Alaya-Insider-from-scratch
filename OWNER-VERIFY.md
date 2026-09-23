# OWNER-VERIFY — browser-only cross-check sheet (2026-09-23)

One line per check: URL → what you should see in a browser → the commit it proves.
No terminal required. For response headers (checks marked **[devtools]**): browser DevTools →
Network tab → click the request → Response Headers.

## Deploy canary

- any page, **[devtools]** → response header `x-app-rev` = `547850c` (or the newer tip in PUSHED.txt) → proves the deploy reached the pushed tip; anything else = UNDEPLOYED.

## Catalogue in server HTML (the A1 class)

- `/products` → the REAL count ("20 curated products" wording) in the initial page, 20 product cards visible with JS OFF (Ctrl+Shift+R then disable JS), `<h1>Products` present → proves P5 (d071c94).
- `/` (home) → hero + curated grid; 8 product cards render without JS (note: home has NO h1 — known open finding, not a regression) → proves P5-shared query (d071c94).
- `/brand/muji` → 6 product cards, title "Muji" → proves P8 brand coverage (24bc36e).
- `/category/fashion` → 200 with the honest empty state (no fake products) → proves P8-2 exclusion + Unit 5 finding (24bc36e / 547850c).
- `/category/lifestyle` → 200, honest empty state; NOT linked from header or footer → proves Unit 5 report (547850c).
- `/compare/le-creuset-dutch-oven-vs-skillet` → both product names are CLICKABLE links to their /product/ pages (not plain text) → proves the compare detail-link fix (24bc36e).
- `/sitemap.xml` → exactly 56 entries: 20 /product/ + 5 /brand/ (muji, aesop, le-creuset, away, bang-olufsen) + 2 /compare/ + 12 /category/ (fashion and lifestyle ABSENT) + 3 /journal/ + 3 /collections/ + 11 index/static → proves P8 both directions (24bc36e).

## Import security (Unit 2)

- any product page, **[devtools]** → view source: 14 `<script>` tags, zero inline `onclick=`/`onerror=` handlers; hostile-looking text (if any product carries markup-looking names) appears escaped (`&lt;`) → proves the boundary shipped intact (1719ee8).

## Journal / P9

- `/journal/best-kitchen-essentials-2024` → 200, exactly one `<h1>`, NO `[product:` fragments visible anywhere, zero product links (grandfathered — this is CORRECT for now) → proves P9 transform + ledger exception (403af03 / 6ac602b).
- `/admin/articles` → open any article → editor shows the product picker (search box + Insert link / Add to related buttons) → proves P9 picker (403af03).

## Admin / Unit 1 import

- `/admin/import` → a real FILE PICKER (choose .csv), a "Download sample CSV" button, a result table after submit, and "Download failures as CSV" when rows are refused; NO paste textarea, no instructions prose → proves Unit 1 (1026916).
- `/admin/import` → click "Download sample CSV" → opens in Excel: one header row + one visibly-fake example row, UTF-8 clean → proves the sample endpoint (1026916).
- `/admin/products` → switch to the **Archived** filter → THE NUMBER YOU SEE IS THE P0 GROUND TRUTH (paste it back; ledger stays UNVERIFIED-FROM-REPO until then) → proves P0 code (3f32e22) and closes the last prod unknown.

## Footer / compliance

- footer of any page → "As an Amazon Associate I earn from qualifying purchases." renders bright white and clearly legible against the dark footer → proves TASK 27 compliance floor (contrast fix).
- header nav → Fashion present, Lifestyle absent → matches Unit 5 report (547850c).

## Cache verdict (Unit 3)

- `/` **[devtools]** → response header `cache-control: no-store` despite the code requesting `s-maxage=300` → confirms the Unit 3 ruling: the HOST EDGE injects it; no code change can remove it. After you flip the hPanel cache toggle, this same check should show the cacheable family — that flip is your action, not code.

## Logged-out security spot checks

- open `/admin` in a private window → redirected to `/admin/login` (302) → proves TASK 2 middleware.
- `/api/admin/products` in a private window → JSON 401 error object (not HTML, not a redirect) → proves TASK 2 + P3 JSON-only shape.
- `/api/categories?flat=true` **[devtools]** → response JSON still carries `id`/`parent_id`/`sort_order` → the TASK 26 leak, deliberately OPEN, tracked in the ledger.

## Ledger anchors

- `TASK-QUEUE.md` → "## CLOSING LEDGER (Unit 6 …)" — every open item with status + owner action.
- `FINDINGS-BATCH2.md` → Unit sections 1–5 + "GRANDFATHERED EXCEPTION" + "THE GROUND-TRUTH COMMAND".
