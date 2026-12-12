# Importing AliExpress WW (Admitad) products

Owner's position, 2026-12-02: approved for **AliExpress WW** in Admitad. This is
how products get from that programme onto the site — and the three places where
the site's own rules, not Admitad, decide.

> Plain-language walkthrough for the owner: **docs/ALIEXPRESS-IMPORT-GUIDE.md**.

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

## The converter (built 2026-12-02)

```
npm run import:admitad -- ali-express-feed.csv \
  --department "Home & Kitchen" \
  --category "Storage & Organisation" \
  --out alaya-import.csv \
  --images images-to-review.csv \
  --limit 200
```

It reads a comma-, semicolon- or tab-separated feed (Admitad exports all
three), finds the columns by alias (`vendor`/`brand`, `currencyId`/`currency`,
`picture`/`image`, `url`/`deeplink`, …), and writes the site's template. It
reports, before you import:

- **columns used** — which real column fed each site field, so a renamed feed
  is visible rather than silent;
- **rows skipped, by reason** — no name, no affiliate link, no placement;
- **links that earn nothing** — a row whose `url` is a raw store page rather
  than a deeplink (imported, but named);
- **brands named by the feed** — created on import if the site does not have
  them (a category never is), listed so nothing appears by accident;
- **renamed titles** — two rows can share a title, and the importer refuses
  the second; the colour from the feed's own `Color` param is appended to keep
  both, and a row with no distinguishing colour is skipped as a duplicate
  listing rather than imported as a refusal;
- **images to review** — every supplier image URL, in a side sheet;
- **images included, on permission** — with `--supplier-images`, `primary_image`
  and `image_source=supplier-permissioned` are emitted per row and the site's
  import copies each file once into its own media library (see below).

### Your deeplink base (owner, 2026-12-02)

Admitad hands you one affiliate link per ad space:

```
https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/
```

On its own that opens the campaign landing page. To point it at a **specific
product** you append `?ulp=` with the product URL percent-encoded — which is
exactly what `--deeplink-template` does to every row whose `url` is still a raw
store page:

```
npm run import:admitad -- feed.csv --category "Storage" \
  --deeplink-template "https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/"
```

- a row already carrying a network deeplink is left **exactly** as it is;
- a raw `aliexpress.com/item/...` page becomes
  `https://rzekl.com/g/1e8d…/?ulp=https%3A%2F%2Fwww.aliexpress.com%2Fitem%2F…`;
- `{url}` / `{URL}` / `{target}` in the template is substituted instead of
  appended, for a template that already has a query string;
- a template that is not absolute `http(s)` is ignored, never guessed.

After a run with a template, "links that earn nothing" should be **0**.

### Other options

Options: `--map categories.json` (`{"12001": "Dept>Category>Sub"}`) to place
rows by the feed's own category id, `--subcategory`, `--tracking-id`,
`--store-label`, `--cta-label`, `--network`, `--allow-no-link`, `--delimiter`.

The conversion rules live in `src/lib/admitad-feed.ts` and are tested there
(26 guards), including one end-to-end test that runs the converter's output
through the site's real importer and asserts **zero row errors**.

What it deliberately cannot do:

- **storage images.** It never writes an image URL into `primary_image` — the
  URLs go to the review sheet instead. Upload the ones you have permission for,
  then fill the column.
- **write editorial copy.** Rows land as `draft` with no `why_we_recommend`,
  `pros`, `cons` or verdict.
- **sync on a schedule.** An unattended feed would publish supplier copy
  without the writing above.

## Second campaign: ChicMe WW (XML, 2026-12-03)

The owner's ChicMe WW export link is the same Admitad builder with a different
format flag:

```
https://export.admitad.com/…/export_adv_products/?user=PID…&code=…&format=xml&feed_id=25178
```

Two things had to change, and both are pinned by tests.

**1. The converter reads XML.** `parseFeed` sniffs the file: if it opens with
`<products>`/`<items>`/`<offers>` it is parsed as Admitad marketplace XML,
otherwise as a delimited table. There is no new flag and no second script. The
XML reader is dependency-free, decodes CDATA and entities, flattens
`<categories><category><name>` into the `category` alias, turns repeated
`<picture>` tags into one pipe-separated list, and turns
`<param name="Color">Red</param>` into the `specifications` pairs the site
expects. Everything downstream — links, images, brands, placement, drafts — is
the same code path as CSV, so the two formats cannot drift.

**2. "Is this a deeplink?" became a positive test.** It used to be "anything
that is not `aliexpress.com`", which quietly left `https://www.chicme.com/…`
pages unwrapped and unflagged — products that earn nothing, reported as fine.
Now a link pays if its host is a recognised affiliate redirect (`admitad.com`,
`rzekl.com`, `ali.pub`, `epn.bz`, `awin1.com`, `prf.hn`, …) and a known
merchant host (`aliexpress.com`, `chicme.com`, `amazon.com`, `amazon.in`)
never does. An unknown host is not assumed to pay: it is wrapped when a
template is supplied, and named in the report when it is not.

ChicMe is a different campaign on a different shop, so it needs its own line:

```
npm run import:admitad -- chicme-feed.xml \
  --department "Fashion" --category "<an existing Fashion category>" \
  --store-label "ChicMe" --cta-label "Shop on ChicMe" \
  --deeplink-template "<the affiliate link from the ChicMe ad space>" \
  --out alaya-chicme.csv --images chicme-images-to-review.csv --limit 200
```

> **Check one link before importing 200.** The `rzekl.com/g/…` link in this
> file belongs to the AliExpress ad space; a deeplink base is per ad space, so
> reusing it can send a ChicMe click to the wrong shop. Copy the affiliate link
> from the ChicMe ad space, or confirm by clicking one output link once. If the
> ChicMe feed already puts deeplinks in `<url>`, the report reads
> `links that earn nothing 0` with no template at all and nothing needs
> wrapping.

### What the real ChicMe file looks like (2026-12-03)

`main-es_products_20261203_191747.xml`, 3.1 MB, served as YML:

```xml
<yml_catalog date="03 Dec 2026 11:32:51">
  <shop>
    <categories><category id="152406fa2d">T-shirt &amp; Tees</category>…</categories>
    <currencies><currency id="EUR" rate="1"/></currencies>
    <offers>
      <offer id="10314925047865" available="true">
        <categoryId>152406fa2d</categoryId>
        <currencyId>EUR</currencyId>
        <name>…</name><description>…</description>
        <param name="Color">Multicolor</param>
        <picture>https://cdn.shopify.com/…jpg</picture>
        <price>18.0</price>
        <url>https://rzekl.com/g/gf807z8tar…/?f_id=25178&amp;ulp=…chicme.com…</url>
        <vendor>chicme</vendor>
      </offer>
```

Four facts follow from that, and the converter now handles all four:

1. **The category is a hash id.** `<categoryId>152406fa2d</categoryId>` is
   meaningless to a human and to `--map`. The shop-level dictionary is read
   first and the id is resolved to `T-shirt & Tees`; the raw id is kept as
   `categoryid`. `--dump-categories map.json` writes every category the feed
   uses as a starter map file.
2. **The links already pay.** Every `<url>` is a `rzekl.com` deeplink carrying
   `?f_id=25178` — the feed id selects ChicMe inside that base. So no
   `--deeplink-template` is needed here, and the report reads
   `links that earn nothing 0`. (This also settles the earlier doubt: the base
   is not AliExpress-only; `f_id` is what picks the campaign.)
3. **`available="false"` means sold out.** Those offers are skipped with
   `unavailable at the source` rather than imported as live products.
4. **`vendor` is `chicme`.** `--brand "ChicMe"` overrides it per run, so the
   rows match the brand the site actually has (or will have). The importer
   creates that brand on the first run and reports it.

Prices are **EUR**, and the pictures are Shopify CDN URLs — still never
imported, still listed in the image sheet for a permission check.

### The ChicMe run, 2026-12-03

Input: the owner's upload `main-es_products_20261203_191641.xml` (3,150,747 B,
1,540 offers, 54 categories, EUR).

```
npm run import:admitad -- chicme.xml \
  --map imports/chicme/chicme-category-map.json \
  --brand "ChicMe" --store-label "ChicMe" --cta-label "Shop on ChicMe" \
  --out alaya-chicme-1540.csv --images chicme-images-to-review.csv
```

```
rows read 1540 · written 1540 · skipped 0
images to review 1540 · links that earn nothing 0
```

Placement was built from the live tree (`categories` in Supabase), not guessed:
Fashion & Apparel>Women's Wardrobe>Dresses & One-Pieces 496, Tops, Shirts &
Blouses 330, Co-ords & Matching Sets 283, Knitwear & Everyday Layers 160,
Activewear, Swim & Intimates 96, Occasion & Tailored Style 88, Denim, Trousers
& Skirts 72; Footwear>Women's Shoes & Sandals 11; Accessories & Eyewear>Belts,
Scarves & Hats 2; Jewellery & Watches>Fashion Jewellery & Curated Sets 2.

The map is `imports/chicme/chicme-category-map.json` (all 54 feed categories →
an existing site path). Two things this run proved about the tool:

- `--category` is now optional when `--map` places every row; unmapped rows are
  skipped with `no placement`, never defaulted anywhere.
- `--brand ""` is how a file is produced for a brand that does not exist yet —
  it blanks the column rather than letting the importer refuse 1,540 rows.

`imports/` is git-ignored: these files are rebuilt on demand and are not source.

### Supplier images, with permission (owner, 2026-12-03)

The owner confirmed the brand permits use of its product images. The rule that
matters is unchanged — **the stored product points at a file on this site** —
so the feed URL is treated as a SOURCE, never as the stored value:

```
npm run import:admitad -- chicme.xml --map … --supplier-images …
```

Each row then carries `primary_image = https://cdn.shopify.com/…` and
`image_source = supplier-permissioned`. At import, `src/lib/image-intake.ts`
downloads the file ONCE, validates it as a real image, writes it into the media
library as `supplier-<key>.<ext>`, and replaces the cell with the local
`/api/uploads/…` path. The provenance value stays on the row.

Guard rails, because this fetches URLs a spreadsheet asked for:

- the supplier allowlist is **exact and tiny**, and every entry carries the
  supplier and the grant beside it in `SUPPLIER_PERMISSIONS`
  (`src/lib/image-intake.ts`): `cdn.shopify.com` (ChicMe) and
  `assets.ajio.com` (Ajio, via the vCommission account, campaign 10364). A
  supplier link keeps its own allowlist — it can never be bounced into Google's
  hosts, or anywhere else; adding a host is a legal act, so it is dated and
  attributed, and the guard suite refuses an entry without a source;
- https only, 8 s timeout, 8 MiB cap, and the bytes must pass the same
  `detectSafeImageMime` validator as an upload;
- the key is a hash of the URL, so re-running reuses the stored file instead of
  downloading it again;
- at most **400 images per run** and at most 2 MB per submission, so the 1,539
  product file finishes over a few runs (each run re-imports the same rows and
  stores the next 400 images).

`?fetchImages=0` turns intake off; with the image columns present and intake
off, the rows are correctly refused as external images.

## Still open

- Scheduled sync, if the owner ever wants it — with the same refusal rules.
- A deeplink base per campaign, not per account (see ChicMe above).
- The feed's own schema: the converter's aliases cover the common Admitad
  field names. If the real export uses something else, the run report prints
  `— (not in feed)` next to the field it could not find, and adding an alias is
  a one-line change.
