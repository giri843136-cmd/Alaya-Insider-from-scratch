# OWNER-VERIFY — browser-only cross-check sheet (2026-09-23)

## 0. CACHE STATE — the one number that decides whether the plan is feasible

(unchanged — see below)

## 0b. TASK 18 / PRIVACY / SNAPSHOTS — the three new checks (2026-09-24)

1. **Banner absent (proves `c791187`)**: open the homepage in a private window, **signed out** → NO cookie banner may appear at the bottom, and NO text starting "We use cookies" anywhere on the page (view-source and search for "We use cookies" → 0 hits). The banner was removed because an anonymous page load sets no cookie at all — the site never asks for that choice.

2. **Privacy sentence visible (proves `c791187`)**: open `/privacy-policy` → the page shows three sections — **Click data**, **Cookies**, **Affiliate links**. The Click data section must contain, word for word: "we keep a one-way, non-reversible summary of the request for up to 60 seconds" and "All click records are deleted after 180 days". The Cookies section must say cookies are set **only** for admin sign-in and that there are **no advertising or cross-site tracking cookies**. The old line "This is a template. Please review and customize with legal counsel" must be GONE from this page. (`/cookie-policy` shows the same disclosure; the Terms page intentionally still says "template" — do not flag it.)

3. **Snapshot landed (proves the opportunist, `bd4aff7` + your `SNAPSHOT_DIR` change)**: after you set `SNAPSHOT_DIR` in hPanel and the site has served at least one request (the first admin page view is enough), go to **`/admin/snapshots`** in the admin → the page must list a snapshot file named like `alaya-YYYYMMDDTHHMMSSZ.db` with a **timestamp from within the last day** and a size of roughly 1–5 MB. That fresh-timestamp file in YOUR OWN listing is the proof a snapshot landed — no log line needed. If the list is empty or the page says snapshots are disabled, the variable didn't reach the app (check the hPanel restart), or the directory wasn't writable — the file listing itself will tell you which.

## Deploy canary

- any page, **[devtools]** → response header `x-app-rev` = the tip in PUSHED.txt (or newer) → proves the deploy reached the pushed tip; anything else = UNDEPLOYED. Note: on 2026-09-24 one deploy stalled ~50 minutes before catching up — if the header lags for more than a few minutes, wait and re-fetch before treating a prod claim as failed.

## Catalogue in server HTML (the A1 class)

(unchanged)

## Import security (Unit 2)

(unchanged)

## Journal / P9

(unchanged)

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
- `/api/categories?flat=true` **[devtools]** → response JSON must carry NO `id`/`parent_id`/`sort_order` → TASK 26 is CLOSED (owner prod proof + agent re-check; fix commit `ec06b80`). The older sheet line calling this "deliberately OPEN" is superseded.

## Ledger anchors

- **Claims check (TASK 15, proves `bb33b18`)**: view-source `/product/muji-aroma-diffuser` → `<title>` must read `Muji Aroma Diffuser | Alaya Insider` — NO "Honest Review". Then check `/product/away-carry-on` → title keeps "Best Travel Luggage" AND the page shows a "Why We Recommend It" section with real reasons — that is the rule working: claims only where the row supports them.
- **og / share-card check (TASK 8, proves `c278862`)**: open `/product/muji-aroma-diffuser` → view-source → `og:title` must be the PRODUCT's title (not "Alaya Insider"), `og:image` must be the product image URL, `og:url` must equal the page URL. On `/` → `og:url` present; `og:image` deliberately absent until you drop `public/images/og-default.jpg`. Any social platform's share-preview debugger will now show the product, not the site name.
- **Canonical check (TASK 7, proves `eb4e07a`)**: view-source on `/products` → `<link rel="canonical" href="https://alayainsider.com/products"/>` present. Then open `/products?search=Aesop` → the canonical must STILL read `.../products` (query variants collapse — that is the rule working). Spot-check `/brand/muji` and one journal article the same way.
- `TASK-QUEUE.md` → "## CLOSING LEDGER (Unit 6 …)" — every open item with status + owner action.
