# vCommission import

## First: the campaigns endpoint is not a product feed

`GET https://api.vcommission.com/v2/publisher/campaigns?apiKey=…` returns
**campaigns** — one row per *advertiser* (Flipkart, Myntra, Ajio …) with its
terms. It is not a catalogue and it contains no products.

vCommission runs on **TUNE / HasOffers**. In TUNE, the offers hang off
`campaign.offers[]`, and the sellable *items* come from a per-advertiser
**product feed** (CSV or XML) issued from the dashboard for that advertiser.

So "start importing products" is two different jobs, and only the second one
produces products:

| Step | Endpoint / artifact | Produces |
| --- | --- | --- |
| 1. See what the key can access | `/v2/publisher/campaigns` | advertisers, campaigns, terms |
| 2. Get items | per-advertiser product feed (CSV/XML) | product rows |
| 3. Convert + review | `npm run import:admitad` | a reviewed CSV |
| 4. Import | admin importer (`/admin/products/import`) | draft products |

Nothing in step 1 can be turned into products without inventing them. That is
the one thing this codebase will not do.

## The key is an Environment secret, never a file

The API takes the key as a **query parameter**, so the request URL is itself a
secret. It is never logged, never returned, and never written to an artifact.

1. **Rotate the key.** One was pasted into a chat, so treat it as exposed.
2. GitHub → **Settings → Environments → New environment** → `vcommission-import`.
3. Add an **Environment secret** named `VCOMMISSION_API_KEY`.
   Use a *secret*, not a repository variable — the workflow guards against
   `vars.`.

## Run it

Actions → **vCommission import** → *Run workflow* → action `campaigns`.

The job is owner-gated, needs no token scope, and only reads. It writes:

- a step summary listing advertisers, campaign status, link counts, countries;
- an artifact `vcommission-campaigns.json` (redacted).

`diagnose` additionally includes the raw response envelope, redacted.

If it fails:

| HTTP | Meaning |
| --- | --- |
| 401 / 403 | Key rejected, or the account is not approved for the publisher API |
| 404 | This path is not available on the account's platform version |
| timeout | The runner could not reach `api.vcommission.com` |

## Then, for actual products

Ask the vCommission dashboard for the **product feed** of each advertiser you
have joined (TUNE exposes these per advertiser). Then:

```bash
npm run import:admitad -- <feed.csv|feed.xml> \
  --map scripts/vcommission-maps/ajio-10364.json \
  --network vCommission --store-label Ajio --cta-label "Shop on Ajio" \
  --tracking-id 134252 \
  --out alaya-import.csv --images images-to-review.csv --limit 200
```

That produces a CSV a person reviews. It refuses unknown categories and images
that are not already on the site, because every product must be written up
before it can be published. Nothing is published automatically.

### Place every row with a map — never one default category

A supplier's category tree is not ours. Running the converter with a single
`--category` puts *every* row there, and the run still reports success: the
first attempt at the 92-row Ajio feed filed 89 rows as "Dresses", including
lipsticks, sunscreens and a hairbrush. Nothing failed. The catalogue was wrong.

So each campaign gets a reviewed map in `scripts/vcommission-maps/`, keyed by the
supplier's own category text, whose values are **existing** taxonomy paths from
`seeds/alaya-taxonomy-v1.csv`:

```json
{
  "Women > Western Wear > Dresses": "Fashion & Apparel>Women's Wardrobe>Dresses & One-Pieces",
  "Women > Personal Care > Face Care": [
    { "match": "sunscreen|\\bspf\\s*(?:3\\d|[4-9]\\d)", "to": "Beauty & Personal Care>Skincare>Sun Care & SPF", "why": "an SPF has its own node" },
    { "match": "face ?wash|cleanser", "to": "Beauty & Personal Care>Skincare>Cleansers & Makeup Removal", "why": "a wash-off cleanser" },
    { "to": "Beauty & Personal Care>Skincare>Moisturisers & Skin Comfort", "why": "bucket fallback" }
  ]
}
```

A bucket that holds different kinds of product (Ajio's "Face Care" has toners,
face washes, moisturisers and a sunscreen) is an **ordered rule list**: the first
rule whose regex matches the product title wins, the entry without `match` is the
fallback, and `why` is printed in the run report so the placement is auditable.

Two guarantees the CLI enforces:

- **Every target must already exist.** `vcommission-category-map.guard.test.ts`
  checks each path against the seed, so a typo or an invented category fails the
  suite instead of failing 89 rows at import.
- **An uncovered bucket is a refusal.** If the map does not cover every category
  the feed uses, the run prints the missing ones and writes **nothing**. Use
  `--dump-categories categories.json` to get a skeleton.

The run report prints where every row lands and which rule placed it. Read it:
it is the difference between a mapping you reviewed and one that merely looks
plausible.

## Why not an unattended sync

An automatic feed-to-live pipeline would produce thin, imageless pages with
invented structure — the failure mode `scripts/admitad-to-alaya-csv.mjs` exists
to prevent. The review gate is the feature.
