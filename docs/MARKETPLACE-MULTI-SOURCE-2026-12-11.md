# Marketplace sync — many sources, one pass

**Date:** 2026-12-11 · **Branch:** `arena/cc60ef82-alaya-insider-from-scratch` (from `main` `86a6afe`)

This is the change that stops "sync" from meaning "sync Ajio". It is the second
half of a decision the repo already made: the sync was written for the first
campaign that had products, and when a second campaign was imported the code had
no way to notice.

---

## 1. The defect, stated plainly

The hourly pass counted tracked rows for `ajio`, fetched campaign 10364's feed,
and reconciled with `source: 'ajio'`. After the Tata CLiQ import
(`sync_source='tatacliq'`, 83 products) those rows were:

- **tracked** — `products.sync_source = 'tatacliq'`, so the health page counts them;
- **never updated** — no code path fetched or reconciled that source.

No error, no log line, no red build. One campaign's code quietly standing for all
of them. It showed up in three places, and all three are fixed together:

| Where | Was | Now |
|---|---|---|
| The tick (`scheduler.ts`) | `tracked(VCOMMISSION_SOURCE)`, one fetch | loops over `feedSources()`, each run isolated |
| The cron endpoint | `?source` defaulted to `ajio`; `KNOWN_SOURCES` a hand-written pair | no `source` ⇒ **every** source; the list comes from the registry |
| The admin page | both buttons sent `source: 'ajio'` | a source picker, defaulting to the first feed source |

---

## 2. The shape

```
src/lib/marketplace-sync/sources.ts   ← WHICH sources, and where their feeds live
src/lib/marketplace-sync/run.ts       ← ONE source, one pass (fetch → snapshot → reconcile)
src/lib/marketplace-sync/scheduler.ts ← chooses WHEN, calls run.ts per source
src/app/api/cron/marketplace-sync   ┐
src/app/api/admin/marketplace-sync  ┴─ both call run.ts; neither owns a copy of the logic
```

Before this, "sync a source" existed three times — in the cron route, the admin
route and the tick — each with its own fetch → snapshot → parse → reconcile. That
is the same two-copies-one-fact mistake that produced the health-page deadlock
earlier. There is now one runner and three callers that differ only in *when* and
*whether writes are allowed*.

### The registry

| slug | store | network | campaign | id column | feed address |
|---|---|---|---|---|---|
| `ajio` | Ajio | vCommission | `10364` | `sku` | published default (no credential) |
| `tatacliq` | Tata CLiQ | vCommission | **not recorded** | `sku` | `VCOMMISSION_TATACLIQ_FEED_URL` |
| `amazon` | Amazon | Amazon | — | `india_asin` | reads the existing price cache |

`tatacliq`'s campaign id is deliberately **null**. The Tata CLiQ deeplinks carry
the publisher account (`cid=340004`) but not a campaign number, and a guessed id
would build a feed URL that looks configured and fetches the wrong file. Until the
dashboard row is read and entered, the source refuses and says so.

---

## 3. The guards, in the order they refuse

1. **Unknown source** → refused by name. Never defaulted to another campaign.
2. **Nothing tracked for that source** → "nothing to sync", no network call. This
   is checked *before* the configuration check: telling an operator to set an
   environment variable for a campaign they have not imported yet sends them to
   fix a thing that was never broken.
3. **No feed address** → refused **without a network call**, naming the variable
   to set. Critically, a source **never falls back to another campaign's
   default** — that would apply Ajio's prices to Tata CLiQ products.
4. **Feed fetched but unusable** (HTML, truncated, zero rows) → the site keeps its
   values; the run says why.
5. **Snapshot older than the freshness limit** → refuse to write from it. A stale
   price presented as current is the defect this feature exists to prevent.

A failure in one source cannot stop another: each pass is wrapped, and the tick
reports every source it attempted.

---

## 4. What the owner sees

Admin → **Marketplace sync**:

- a **source picker** when more than one feed source is registered
  (shows "Ajio — 89 tracked", "Tata CLiQ — 83 tracked");
- an amber panel when a source is **tracked but cannot sync**, naming the exact
  environment variable — the state that previously had no error anywhere;
- the run result shows the refusal **reason**, not only an error code.

The hourly GitHub workflow now calls the endpoint with **no `source`** (every
source) and the step summary prints **one block per source**. A run where Ajio
moved 40 prices and Tata CLiQ refused is not "a sync", and the summary no longer
reports it as one.

### To turn Tata CLiQ on

1. vCommission dashboard → the Tata CLiQ feed row → **Download** → copy the URL.
2. hPanel → Environment variables → add
   `VCOMMISSION_TATACLIQ_FEED_URL` = that URL.
3. Restart the app (the tick reads `process.env` per run, but the host must still
   pick up the new variable), then Admin → Marketplace sync → pick Tata CLiQ →
   **Preview only**, then **Run now**.
4. Alternatively, without any environment variable: pick Tata CLiQ in the page and
   **upload the downloaded file** — it is stored as a dated snapshot the hourly
   pass then works from.

---

## 5. Tests

`src/lib/__tests__/marketplace-multi-source.guard.test.ts` — 11 tests:

- the registry agrees with the adapter's published Ajio campaign (a drift would
  fetch the wrong file), every source has a unique slug/label/id column, and
  `tatacliq` is registered;
- a blocked source names its environment variable and unblocks when it is set;
- **no source falls back to another campaign's default URL**;
- an unknown source is refused by name; a blocked source refuses without fetching
  while still reporting its tracked count; an untracked source says "nothing to sync";
- the status reports per source, so one healthy source cannot hide a stuck one;
- the cron route and the tick derive their source list from the registry, and the
  workflow asks for every source rather than a hardcoded campaign.

Updated: `marketplace-feed-upload.guard.test.ts` — the upload path now hands bytes
to the runner, so the test follows the code it guards instead of pinning the
route's private fetch. `marketplace-scheduler.guard.test.ts` passes unchanged.

Full sync suite: **81 tests passing** across 9 files (was 80).
