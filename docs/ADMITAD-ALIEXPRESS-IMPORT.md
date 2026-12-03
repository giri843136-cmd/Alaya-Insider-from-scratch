# Importing AliExpress WW (Admitad) products

Owner's position, 2026-12-02: approved for **AliExpress WW** in Admitad. This is
how products get from that programme onto the site — and the three places where
the site's own rules, not Admitad, decide.

## Step 1 — get the feed out of Admitad

Admitad gives publishers product data as a **feed**, not as a file shaped for
this site:

- **Tools → Product feeds** (feeds.admitad.com): create a feed for the AliExpress
  WW campaign, pick **CSV**, select the fields you want, and you get a URL (often
  a `.zip` containing one CSV). It can be regenerated on a schedule.
- Or the publisher **API** (`getProducts`) for the same campaign, paginated.

Admitad's column names are its own (`name`, `price`, `oldprice`, `currencyId`,
`picture`, `url`, `vendor`, `description`, `param…`), and the `url` is the
**deeplink** — that is the only link that pays. A raw `aliexpress.com` URL in
the site earns nothing.

## Step 2 — map it to the site's own CSV

The importer is one strict schema. Download it from
**Admin → Import → “Download sample CSV”** (or `/api/products/sample-csv`).
Required: `name`, `category`. Everything else is optional and, on an update,
*absent means keep* while *an empty cell means clear*.

| Alaya column | From an Admitad/AliExpress row |
| --- | --- |
| `name` | `name` (trim to ≤200 characters — the importer refuses longer) |
| `slug` | leave blank; derived from the name, or supply your own |
| `category` / `department` | **yours**, not theirs — Admitad's category ids mean nothing here |
| `brand` | `vendor` — must already exist on the site |
| `global_affiliate_url` | `url` (the Admitad deeplink) |
| `global_affiliate_network` | `Admitad` |
| `global_tracking_id` | your Admitad campaign/tracking id, if you use one |
| `global_store_label` | `AliExpress` — **new in this change**, see below |
| `global_cta_label` | `Shop on AliExpress` |
| `global_active` | `yes` |
| `short_description` | `description`, trimmed to one or two sentences |
| `specifications` | `param` pairs, `Label: Value\|Label: Value` |
| `primary_image`, `gallery_images` | a **site-local** path — see step 3 |
| `image_source` | `supplier-permissioned` (only when that is true) |
| `rating`, `review_count` | only if the feed actually carries them; never invented |
| `status` | leave `draft` |

Leave `india_*` empty: the India column is Amazon.in's, and a deeplink that
opens a worldwide store is not an India destination.

## Step 3 — the two rules that change what you can import

1. **Images must be on the site.** The importer refuses external image URLs by
   design (`resolveImageUrl`), and the provenance rule is explicit: an image
   taken from a listing is Program Content and must not be stored. So a feed's
   `picture` column cannot be used as-is. Either the supplier has given you
   permission (record `supplier-permissioned` after uploading the file to the
   media library) or the product ships with no image until you make one.
2. **Categories and brands are never created by an import.** A row naming a
   category that does not exist is refused, and the same goes for a brand.
   Create the destination categories (or use existing ones) first.

## Step 4 — import

Admin → **Import** → upload the CSV (or XLSX) → the dry run lists every row
error and every dropped field before anything is written. Products land as
**drafts**; nothing is published until you edit it and publish.

Editorial fields (`why_we_recommend`, `best_for`, `pros`, `cons`,
`buying_advice`, `verdict`, the reviewer fields) are not in a supplier feed and
must not be invented — an imported AliExpress row is a *lead*, and publishing it
without that writing would produce exactly the thin page the site's own rules
were built to prevent.

## What this change added

`global_store_label` and `india_store_label` are now CSV columns. Without them
every imported AliExpress product would have shown the shopper:

> Shop at **ad.admitad.com**

because the buy panel names the shop from the URL's host, and the network's
deeplink host is the shape of the link, not the shop. With the column set to
`AliExpress`, the panel reads "SHOP ALIEXPRESS / Worldwide" — the same fix the
owner made by hand for Amazon short links on 2026-11-30.

## Not built yet

- **The feed → CSV converter.** It needs three real rows from the owner's feed
  (or the feed URL): Admitad's exact column set differs per campaign, and a
  converter written against a guessed schema would silently drop fields.
- Scheduled sync. Today an import is a file the owner uploads, and that is
  deliberate: an unattended feed would publish supplier copy without the
  editorial work above.
