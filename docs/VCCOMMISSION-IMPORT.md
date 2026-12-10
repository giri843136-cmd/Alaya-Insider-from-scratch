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
  --department "Fashion" --category "Dresses" \
  --out alaya-import.csv --limit 200
```

That produces a CSV a person reviews. It refuses unknown categories and images
that are not already on the site, because every product must be written up
before it can be published. Nothing is published automatically.

## Why not an unattended sync

An automatic feed-to-live pipeline would produce thin, imageless pages with
invented structure — the failure mode `scripts/admitad-to-alaya-csv.mjs` exists
to prevent. The review gate is the feature.
