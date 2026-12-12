# Marketplace sync — how "every marketplace change updates the site" actually works

Owner, 2026-12-10:

> "if any price changed in ajio or any platform it should be automatically updated
> in website, if any item is out of stock it should show out of stock — literally
> whatever changes happens in any marketplaces it should automatically updated in
> my website … if any price is dropped it should try to promote … literally it
> should do everything which top 0.1% affiliate websites team will do, all
> automatically."

This document is the design that sentence asked for, and the part it cannot be
allowed to mean.

---

## 1. The loop

```
marketplace ──► adapter ──► FeedFact ──► planner ──► writer ──► products
   (feed or cache)                          (decide)  (journal)      │
                                                                     ▼
                                              /product/[slug] · cards · admin
```

| Piece | File | Job |
|---|---|---|
| Adapter (Ajio/vCommission) | `src/lib/marketplace-sync/vcommission-adapter.ts` | Download the campaign product feed (gzip / CSV / TSV / JSON), parse it, report how much of it was usable. |
| Adapter (Amazon) | `src/lib/marketplace-sync/amazon.ts` | Read the cache `/api/cron/amazon-prices` already maintains. No second API call. |
| Planner | `src/lib/marketplace-sync/plan.ts` | Decide what one row does, and **refuse to act** when the feed did not actually say. |
| Writer | `src/lib/marketplace-sync/writer.ts` | The only thing that writes. One transaction, one ledger row per product per source. |
| Vocabulary | `src/lib/marketplace-sync/availability.ts` | `'' \| 'in_stock' \| 'out_of_stock'` — one spelling, so no source can invent its own. |
| Cron | `src/app/api/cron/marketplace-sync/route.ts` | Runs it, header-auth only (`cron-auth.ts`). |
| Schedule | `.github/workflows/marketplace-sync.yml` | Hourly at :17 — offset from `amazon-prices` so the two never overlap. |
| Operator surface | `/admin/marketplace-sync` + `/api/admin/marketplace-sync` | Is it running? What changed? What sold out? What is worth promoting? |

**Cadence — measured, not guessed.** The vCommission dashboard says feed
`6a72d8e89dbc0b703c55df37` (campaign 10364) is **regenerated every 24 hours**
(seen 2026-12-10). So:

| What | How often | Why |
|---|---|---|
| Download the feed file | every 12 h | a failed pull is retried inside the marketplace's own 24 h window |
| Reconcile the site | hourly (:17) | cheap; replays the stored file |
| Refuse to write | from a file older than 30 h | a stale price presented as current is the defect this feature exists to prevent |

Pulling 24 times a day would make us *look* fresher without being fresher, and
the report would claim a freshness the marketplace never issued.

### The feed snapshot

Every download is stored, gzip-compressed, byte-for-byte, before it is used
(`marketplace_feed_snapshot`). That buys three things:

- a failed pull **replays the last complete file** instead of skipping the day —
  and the report states the file's age in hours;
- a **truncated** pull is detected (content-length short, or the file ending
  inside a quoted field) and is never stored as the copy to replay — a truncated
  feed parses perfectly into a smaller catalogue, which is indistinguishable from
  a mass delisting;
- "what did the marketplace say on 9 December" is answerable months later.

### What the dashboard's link actually is

The feed row shows
`track.vcommission.com/t/MTM0MjUyXzEwMzY0/?url_id=undefined&prl=undefined&url=null`.
That is the **tracking/redirect link with a null placeholder**, not the file's
address. Fetched as a feed it returns an HTML page — which parses to zero rows and
looks like an empty catalogue, so the adapter now refuses it by name:

> "VCOMMISSION_FEED_URL returned a web page, not a feed file — that is the
> dashboard or a tracking link, not the feed download address."

The real address is the **download** control on that row. It carries a token, so it
lives in `VCOMMISSION_FEED_URL` and nowhere else.

---

## 2. What it changes, and — more importantly — what it never changes

### Changed automatically
- `products.current_price` — from the feed only.
- `products.previous_price` — **only** when a price actually falls, and only to
  the price we ourselves last recorded. That is what makes "was ₹4,999, now
  ₹1,190" a provable statement instead of a restatement of the shop's MRP.
- `products.availability` — `in_stock` / `out_of_stock` / `''` (unknown).
- `products.price_updated_at` — when the price was last *confirmed*.
- `product_market_sync` — the ledger: supplier id, previous price, last price,
  last availability, last result, last error, when it changed, when it was checked.

### Never changed by the sync
- **`status`.** Publication is the owner's decision and belongs behind the admin
  publish gate. This is the standing rule — *publish nothing automatically* — and
  it does not bend for a price feed. A sold-out product stays `published`, and
  the page says it is sold out. Hiding it would lose the reader, the link, and
  the record that the product was ever curated.
- **Editorial copy.** No description, title, image, category or recommendation is
  ever rewritten by a feed. An automated system that edits a review has invented
  a reviewer.
- **Prices when the feed is silent.** A missing row, a blank price, a zero, a
  currency-only cell — all mean *leave it alone*, and the run says so. A blank
  price is not free; a missing row is not a deletion.

### Tested, not asserted
- `src/lib/__tests__/marketplace-sync.guard.test.ts` — parsing, money formats
  (including Indian grouping), three-valued availability, and the refusal cases.
- `src/lib/__tests__/marketplace-sync-writer.guard.test.ts` — against a real
  database: a draft stays a draft, a sold-out row stays published, the ledger
  records what it replaced, a dry run writes nothing.
- `src/lib/__tests__/marketplace-sync-e2e.guard.test.ts` — **the whole loop**: the
  committed 89-row file is imported, then a *later* feed is pushed through the
  sync, and the test reads back what a shopper's page would show.

---

## 3. Price drops, promoted without publishing a price

This site publishes **no prices**. That is policy, not an oversight
(`src/lib/public-product.ts`, `DestinationSelector`, the curation policy). A
number on the page would be wrong within the hour and would make the storefront a
worse price check than the shop it links to.

So a drop is promoted as a **fact about our own record**, not a number:

- A drop is recorded only when the price we held falls by ≥ ₹0.50. A price
  *increase* never becomes a "was" price — that would fake a discount backwards.
- The product page shows a quiet **"Reduced — the price dropped at the retailer
  since we last checked"** note with no figure, and still sends the reader to the
  shop for today's price.
- `/admin/marketplace-sync` lists the internal deal queue: ≥15% below our last
  recorded price, still in stock, recorded in the last 14 days, biggest first.
  Those figures never reach the storefront.
- The hourly workflow writes the same queue into its run summary.

This is the honest version of "promote the drop": the reader learns something
true and urgent, and the site never becomes a stale price board.

---

## 4. How a row becomes tracked at all

The sync only touches rows whose `products.sync_source` names it. Everything else
is invisible to it — the safe default for the 3,000-odd rows imported before this
existed.

- Conversion: `scripts/admitad-to-alaya-csv.mjs --sync-source ajio`
- Attaching ids to an already-converted file:
  `node scripts/attach-sync-ids.mjs --ready <file> --feed <campaign feed> --source ajio`
  It matches on **the product page inside the tracking link** first (the
  supplier's own identity, 89/89 on the committed file), the **title** second,
  and refuses on ambiguity or conflict rather than guessing.
- Import: the `sync_source` column is validated (`^[a-z0-9][a-z0-9-]{0,31}$`) and
  written on create *and* on re-import. A re-import that omits the column leaves
  it as it was, so a row cannot silently fall out of the sync.

---

## 5. Operating it

### Configuration: none required

The sync runs **inside the site process** (`src/lib/marketplace-sync/scheduler.ts`,
started from `initializeDatabase()` beside the offsite-backup scheduler). No
secret, no second dashboard, no chance of a green build hiding an idle feature.

| Piece | Needs |
|---|---|
| Hourly tick inside the app | nothing — it is part of the deploy |
| Feed download | nothing — `VCOMMISSION_FEED_URL_DEFAULT` carries no credential |
| `CRON_SECRET` | only for the **optional** GitHub workflow and the admin button |

### When the download URL answers with a web page

Observed 2026-12-10 on the **default** address (the campaign 10364 download
control): a server-side fetch got HTML back, not a file. The dashboard's row
offers a *tracking* link (`track.vcommission.com/t/…?url=null` — `url=null` is a
placeholder on the network's side), and the download control itself may sit
behind a publisher session. Neither can be made to work from a server fetch by
retrying, and the sync says which one it hit:

| What the page was | What the message says | What fixes it |
|---|---|---|
| `url=null` tracking redirect | "a tracking redirect whose target is literally `null`" | use the row's **Download** action |
| password / sign-in wall | "a sign-in page — a server fetch cannot have a session" | download in a browser, then **upload** |
| any other redirect | names the host (and the page title) | open the row, copy the address the download uses |

**Upload is the supported path, not a workaround.** `POST
/api/admin/marketplace-sync` accepts `feedCsv`, and the dashboard shows a file
input. The upload is stored as a real dated snapshot, so the hourly pass and
every later run work from it — the file is needed **once**, not every hour.

The one rule that does not bend: a web page is never parsed as a catalogue. That
check lives in the single decoder (`decodeBody`), so it applies to a live pull, an
upload and a replayed snapshot alike.
| `VCOMMISSION_API_KEY` | not used by the sync at all (only the campaign-listing workflow) |

Why the in-process tick rather than relying on the workflow: the workflow needs a
repository secret, and a scheduler that depends on a value being copied between
two dashboards is a scheduler that can be silently off. The host runs this app as
a long-lived Node process, so the app can simply do the work itself.

The GitHub workflow (`marketplace-sync.yml`) remains, unchanged, as a second
trigger and a public record of each run. If its secret is absent it says so and
does nothing; the site keeps updating either way.

### First run and what to expect

1. Deploy. The tick starts with the app; its first pass is a minute after boot.
2. Open **Admin → Marketplace Sync**. The header says whether the automatic tick
   is alive and when it last ran — that is the difference between "deployed" and
   "working".
3. Press **Preview only** for a genuine dry run (real diff, no writes), then
   **Run now** to force a live pull.
4. The page then shows the feed file's age, how many rows it held, what changed,
   what sold out, and what is worth promoting.

Failure modes, all reported rather than guessed:

| Situation | What happens |
|---|---|
| No feed URL / download fails | Replays the last complete snapshot, **reported with its age**; HTTP 503 only if that is past 30 h |
| Downloaded body is an HTML page | Refused by name (`…returned a web page, not a feed file`), snapshot replayed |
| Download cut short | Detected against content-length; the partial file is journalled but never replayed |
| File ends mid-record | Marked incomplete; never chosen for replay |
| Feed is empty / unparseable | `Feed parsed to zero rows`, site unchanged |
| Product absent from the feed | Row untouched, counted as `untouched` |
| Price blank or zero | Row untouched, counted as `untouched` |
| Row sold out | `availability = 'out_of_stock'`, page says so, still published |
| Row back | `availability = 'in_stock'` |
| Amazon item delisted | `out_of_stock` from the cache; no network call |

---

## 6. What this deliberately does NOT do

- It does not scrape marketplace HTML. Feeds and official APIs only.
- It does not auto-publish, auto-archive or auto-unpublish.
- It does not invent a price, a list price, a discount or a "was" figure.
- It does not turn a failed check into a sold-out state. Unknown is its own
  state, and it renders as nothing.
- It does not rotate the vCommission API key — **that is still outstanding** and
  is an owner action, not a code change.
