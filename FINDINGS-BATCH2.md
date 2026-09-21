# FINDINGS — Batch 2 re-verification passes (2026-09-21)

Owner-defined format: six passes, each run as a human would, each returning FINDINGS ONLY —
ranked, with the live observation pasted next to every claim. No fixes in these commits.
Deploy evidence for every observation: `x-app-rev` + build marker, both reading the commit
shown under each pass header. No adjectives without a command output beside them.

---

## PASS A — anonymous visitor on a phone, no cache, no login

Method: iPhone Safari UA (`Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 …)`), fresh curl per
request (no cookie jar, no cached anything), plus headless Chrome `--window-size=390,844`
(post-hydration DOM) where the server HTML and hydrated DOM differ. Deploy evidence at
time of every fetch below: `x-app-rev: 8e9ca59` (read 08:02:05Z and again on the 404 route).

### A1 — BLOCKER: `/products` serves ZERO products without JavaScript

Server HTML carries no product links at all; only after client hydration do 20 appear.

```
curl -sS -A "$UA" https://alayainsider.com/products          -> 200, 35,852 bytes
  grep -oE 'href="/product/[^"]+"'                           -> 0 matches
headless Chrome dump-dom (390x844, virtual-time 12000ms)     -> 54,646 bytes
  grep -oE '/product/[a-z0-9-]+' | sort -u                   -> 20 products
```

Impact: a no-JS visitor (and every crawler that does not execute JS) sees an EMPTY product
listing; on a slow phone the first paint of the site's main listing page is blank. Home and
`/category/home` DO server-render their product links (6 and 9 respectively), so the listing
page is the outlier. Cross-ref: this same observation is input to pass E (indexability).

### A2 — BLOCKER: `/category/fashion` is empty even AFTER full hydration

A top-nav category (linked 4x from home) has no products at all — not a rendering issue,
an empty inventory behind a promoted navigation link.

```
home hrefs: href="/category/fashion" x4
headless Chrome dump-dom of /category/fashion, post-JS product links -> 0
```

Impact: an anonymous visitor clicking "Fashion" from the nav lands on a page with nothing
on it. (Sibling category `/category/home` serves 9 server-rendered product links.)

### A3 — HIGH: category image `home.jpg` serves 200 with ZERO bytes

The host serves an empty image where the repo file is 211 KB — a deploy/upload defect,
not a repo defect (file on disk is intact).

```
prod:  curl -o /dev/null -w '%{http_code} %{size_download}B type=%{content_type}'
         https://alayainsider.com/images/categories/home.jpg
       -> 200 0B type=image/jpeg
repo:  ls -la public/images/categories/home.jpg -> 211018 bytes (Aug 21 14:55)
```

Impact: broken/blank image wherever `home.jpg` is referenced. All other sampled images
were not individually probed — this pass flags the class: verify every referenced image
returns nonzero bytes (recommended owner/host check, or a follow-up pass).

### A4 — MEDIUM: home page has no `<h1>`

```
curl -sS -A "$UA" https://alayainsider.com/ | grep -oE '<h1[^>]*>' -> 0 matches
(product and category pages DO have h1, e.g. "Le Creuset Dutch Oven 5.5 Qt")
```

### A5 — MEDIUM: 404 page wears the homepage title, no h1

```
curl /this-page-does-not-exist-xyz -> 404, 19,510 bytes
  <title>Alaya Insider — Better Products. Better Choices.</title>   (generic home title)
  <h1> -> NONE
Headers: x-app-rev: 8e9ca59 PRESENT (canary covers the 404 route)
```

Impact: a mistyped URL gives a dead end with no wayfinding text of its own.

### Observed-good (negative findings — checked, nothing found)

- 11 paths crawled anonymous: `/`, `/products`, 2x `/product/*`, 2x `/category/*`,
  `/brands`, `/collections`, `/journal`, `/journal/best-kitchen-essentials-2024`,
  `/compare`, plus one deliberate 404 — every real page 200 with a sensible title.
- Viewport meta present (`width=device-width, initial-scale=1`).
- Home HTML carries zero `undefined` / `NaN` / `[object` / `ERR_` markers.
- Home exposes a full nav: products (incl. `?sort=popular`, `?editors_pick=true`),
  journal, collections, 6 categories, 6 product cross-links, policy pages.
- Security headers intact on every sampled response (established earlier this session
  against `x-app-rev: ead4dfa`; unchanged policy).

---
*(passes B–F append below, one per commit, same rules)*

## PASS B — a buyer deciding whether to click out

Method: every public page fetched (`x-app-rev: 6900dda` at fetch time), scripts/styles
stripped, one sentence per line; claim-shaped greps (commerce verbs, order/shipment words,
refund/return/warranty, payment, stock, guarantees, price-accuracy promises, testing
overclaims) run over ALL 20 sitemap product pages + 16 other public pages. Line numbers
below refer to the tag-stripped text dumps of this pass (sentence text quoted verbatim,
which is the durable locator).

### B1 — HIGH (TASK 15's named target, still live): "Honest Review" overclaim

TASK 15 ("remove 'Honest Review'/testing overclaims") is open in the queue; pass B
confirms the phrase is still served:

```
muji-aroma-diffuser  <title>:  "Muji Aroma Diffuser — Honest Review | Alaya Insider"
journal/aesop-skincare-review <title> + h1 (dump lines 1, 19, 21):
  "Honest Review: Aesop Skincare Range"
home.txt:160 + journal.txt:32: card labels "Honest Review: Aesop Skincare Range"
```

Why it matters: "Honest Review" asserts hands-on verdict authority for affiliate content
that discloses "We may earn a commission…" on the same page. Not a commerce-verb blocker
(implies nothing about orders/payment/delivery), but it is the credibility overclaim
TASK 15 exists to remove, and it is cited in 6 live surface references.

### B2 — LOW/MEDIUM: "Buy-It-For-Life" positioning in product title

```
le-creuset-dutch-oven <title>: "Le Creuset Dutch Oven 5.5 Qt — Buy-It-For-Life | Alaya Insider"
body: "Home cooks who want buy-it-for-life cookware"
```

Editorial durability positioning, not a site-service promise — outside the owner's blocker
class, flagged for TASK 15's judgment alongside B1.

### B3 — Observed-good: the only price sentence on any product page is a DISCLAIMER

```
every sampled product page (e.g. p-lc.txt:41,47,50):
  "We don't publish prices here — Amazon's price changes constantly. Tap to see
   today's price and availability."
```

The site explicitly disclaims price accuracy and routes the buyer off-site for the live
number. CTA labels are "Buy on Amazon" / "Check price on Amazon.in/.com" — no native
checkout is implied anywhere.

### B4 — Observed-good: zero commerce-verb, guarantee, or stock claims sitewide

Full sweep output: all 20 product pages returned "clean" on the combined
commerce/guarantee/testing grep except the B1 title hits; 16 other public pages likewise.
No "we ship/deliver/process/sell", no "your order", no refund/return/warranty text, no
"in stock", no "best/lowest price", no "updated daily", no "we tested"/"hands-on" body
claims. Affiliate disclosure present on product pages (p-lc.txt:88: "We may earn a
commission from qualifying purchases… This does not affect the price you pay.").

---
*(passes C–F append below, one per commit, same rules)*
