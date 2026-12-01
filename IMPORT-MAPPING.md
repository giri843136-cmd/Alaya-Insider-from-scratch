# Import mapping guide — the AS-1 master plan (updated 2026-12-01)

## What you can upload

A **.csv** file, or an **Excel workbook (.xlsx)** — the importer reads the
workbook's **first sheet** directly, no conversion needed. Cell values are read
exactly as Excel shows them: a formula contributes its last computed value, an
error cell (`#N/A`, `#REF!`) contributes nothing, and a blank cell stays blank
(never a default). The first row of the sheet is the header row, exactly as it
would be in the CSV. Legacy `.xls` (Excel 97-2003) is not readable — Save As
`.xlsx` or `.csv`.


Every CSV row's `category` cell must name an EXISTING category. Unknown
categories are REFUSED at import (never auto-created) — the P4 owner ruling,
because a category row rewrites the nav tree.

The live tree is the owner's 451-node master plan (`seeds/alaya-taxonomy-v1.csv`,
loaded by `applyCategoryTaxonomy`): 15 departments, their children, and the
parked legacy rows that are never routed.

The `brand` cell is different: a brand named in your file is **created on
import** (owner ruling 2026-11-29 — the product is worth more than the missing
catalogue row). The preview lists every brand it will create before you press
Apply, and the result reports them as `brandsCreated`; nothing is added
silently.

## The three columns: department → category → subcategory

The site's tree is **Department → Category → Subcategory**, the same three words
the product editor uses, and the sheet uses the same three words in the same
order:

| column | level | rule |
| --- | --- | --- |
| `department` | 1 | optional. Names an EXISTING department. |
| `category` | 2 | required. With a `department` cell, must be that department's child. |
| `subcategory` | 3 | optional. Must be a child of the named `category`. |

With a `department` cell the row is placed **down** the tree and nothing is
guessed sideways. A `category` that is not under the named department is
refused, with both names in the sentence — the file has said where the row
belongs, so a mismatch is a typo, not a shape:

```
"Personal Tech & Mobile" is not a category under "Fashion & Apparel" — check the
department column, or move that category under it first
```

A `subcategory` from another branch is dropped with a warning instead; the
product still imports under its category. An unknown `department` is refused,
never created.

**Sheets without a `department` column keep working, unchanged.** Every file
already in circulation is read exactly as it was before this column existed —
the two-column shape below.

## Which way round is the row? (sheets without a department column)

A file can name the row either way round, and the importer resolves the pair by
relationship rather than by column position:

- `category` = a branch, `subcategory` = one of its children → used as written
  (the usual export).
- `category` = the most specific node, `subcategory` = the branch it sits in
  (`Fashion & Apparel > Women's Wardrobe`) → the product is filed under the
  branch with the specific node as its subcategory, and the row says so.
- `subcategory` names nothing on this site, or a node in another branch → the
  cell is left out with a warning; the product still imports under `category`.

A `category` that names nothing is still a refusal — a product has to live
somewhere real. HTML entities are decoded first, because a scraped sheet writes
`Fashion &amp; Apparel &gt; Women's Wardrobe` and `Liu &amp; Qu`: both are read as
the text they are, not the escaping.

## Departments (the main tier)

`Electronics & Computing` · `Appliances & Climate` · `Fashion & Apparel` ·
`Beauty & Personal Care` · `Health & Wellness` · `Home, Furniture & Kitchen` ·
`Toys & Games` · `Sports & Outdoors` · `Automotive & Mobility` ·
`Arts, Crafts & Sewing` · `Tools, Home Improvement & Industrial` ·
`Garden, Patio & Outdoor Living` · `Luggage & Travel` ·
`Collectibles, Art & Handmade` · `Party, Seasonal & Gifts`.

## THE FURNITURE-ROWS NOTE (re-pinned to AS-1)

Furniture is **not a department of its own** any more. AS-1 parks the legacy
`Furniture` main (it is never resurrected on a fresh host) and the master plan
carries the class as a child of Home:

- every furniture row's `category` cell is **`Home & Décor`** (`home-decor`) or
  **`Furniture by Room`** (`furniture-by-room`) — one home per row, never a new
  top-level category;
- writing `Furniture` in the cell now REFUSES (unknown category), which is the
  honest outcome: the guide must not name rows the site cannot serve.

## Home & Kitchen — the live children

| Category cell (exact) | slug | Takes these product classes |
|---|---|---|
| Home & Décor | `home-decor` | vases, candles, throws, mirrors, prints, frames |
| Furniture by Room | `furniture-by-room` | living-room, bedroom and small-space furniture |
| Dreamland Essentials | `dreamland-essentials` | bedding, pillows, mattress protectors |
| The Kitchen Table | `the-kitchen-table` | dinnerware, serveware, cutlery, table linens |
| Bath Rituals | `bath-rituals` | towels, bath storage, spa accessories |
| Organised Living | `organised-living` | drawer dividers, shelf risers, baskets, label makers |
| Home Care & Cleaning | `home-care-cleaning` | mops, brooms, doormats, brushes, sprays, gloves |
| Light & Ventilation | `light-ventilation` | lamps, night lights, fans, humidifiers, purifiers |

Every one of these rows carries its reviewed art and `image_source =
owner-generated`; none is created by an importer.

## How the `category` cell resolves (and the ampersand caveat)

The importer matches the cell against a category's **exact name OR its
slugified form**. Two rules follow, pinned by the AG suite:

- **Ampersand names resolve ONLY by their exact Name.** slugify turns "&" into
  "and", so `Home & Décor` slugifies to `home-and-decor` (never `home-decor`)
  and `Home, Furniture & Kitchen` never slugifies back to `home-kitchen`. For
  those rows write the exact Name — e.g. `Home & Décor`,
  `Home Care & Cleaning`, `Light & Ventilation`.
- **Plain names work either way.** `Furniture by Room`, `Dreamland Essentials`,
  `The Kitchen Table`, `Bath Rituals`, `Organised Living` resolve by Name or by
  their slug (`furniture-by-room`, `dreamland-essentials`, …).

## Tie-breaks (one home per product)

- Garment-care tools (steamers, lint removers) → `Fabric Care`; surface care
  (mops, doormats) → `Home Care & Cleaning`; cleaning supplies (brushes,
  sprays, gloves) → `Home Care & Cleaning`.
- Clothing storage → `Organised Living`, UNLESS the item is garment-care →
  `Fabric Care`.
- A row that could sit in two subs gets ONE home — the importer refuses to
  create a second category and the guide (not the CSV) decides which.

## Numbers written the way a person writes them (2026-11-29)

`current_price`, `previous_price`, `rating` and `review_count` are read through
the formatting: `$1,299.00` → `1299.00`, `₹1,299` → `1299`,
`4.5 out of 5 stars` → `4.5`, `2,481` → `2481`. Each conversion is **stated on
its row** ("current_price read as 1299.00 (from "$1,299.00")") — nothing is
changed quietly.

The value is any number the cell states — the owner's own label in front of it
does not hide it: `Rated 4.5 out of 5` → `4.5`, `Cost: $1,299.00 (approx.)` →
`1299.00`, `Size 10, $49.99` → `49.99`. A cell with no number at all is left as
written and fails the number check in its own words.

A **range** is not a number and is still refused: `$18.99 - $24.99` names two
prices, and picking one would be inventing a price. The row's error says so and
quotes the cell; put a single number in the cell.

## Images from your own Google Drive (2026-11-29)

A product image must be a file **on this site**. Product images pointing at any
other website are refused — that rule has not changed.

What changed is that you no longer have to upload them by hand. When a cell
holds a Google Drive link
(`drive.google.com/uc?export=view&id=…`, `…/file/d/<id>/view`,
`…/thumbnail?id=…&sz=w600`), the importer:

1. downloads the file once (8 s timeout, 8 MB cap, https and Google image hosts
   only, redirects followed only to those hosts);
2. checks the bytes are a real image (JPEG / PNG / GIF / WebP) — an HTML "sign
   in" page is refused and named as such;
3. stores it in the site's media library exactly like Admin → Upload, with a
   `media` row, so it also appears there;
4. rewrites the cell to `/api/uploads/…` — the product points at a local file.

Names are derived from the Drive file id, so re-running an import **reuses** what
is already stored instead of downloading it again, and a failed link can be fixed
and retried without duplicating anything.

Limits and honesty: up to 120 new images per run, and at most ~45 seconds of
downloading (already-stored ones don't count and are never re-downloaded). The
panel states how many links the file contained, how many were copied, and how
many are waiting — pressing Preview again continues where it stopped;
a link that fails leaves its cell untouched, so the row keeps a refusal naming
the field, the URL and the reason (`not shared as "Anyone with the link"`, HTTP
error, too large, not an image). `?fetchImages=0` turns the whole step off.

A link is read in every spelling a spreadsheet produces — `&` or `&amp;`, `https`
or `http` (the download itself is always https), and a link wrapped across a line
inside the cell. A link is judged at the moment it is used: the importer resolves it to the file
already on the site by **file id**, and if the link was mangled on its way
through a spreadsheet (double-escaped ampersands, a wrapped line) the id is still
found. A stored image is never refused for the spelling of its link.

Files must be shared **"Anyone with the link"** — the importer has no Google
account and never will.

## How many images a product shows (2026-11-30)

`gallery_images` is a **list**, and the separator is yours to choose: a pipe
(`a|b`), a comma (`a,b`), a semicolon (`a;b`), or one link per **line** inside
the cell. Every address is read. The primary image is a separate column and
counts as the first image.

A product shows **at most six images** (primary + five gallery). A row naming
more is imported with the first six and the row says how many were left out —
never silently.

Rows imported before this rule are still fixed on the page: a gallery stored as
one string holding several addresses is expanded when the product is rendered,
so no re-import is needed to see them.

## One wrong cell no longer loses the product (2026-11-29)

Two fields used to take an entire row down. They no longer do — they are **left
out and named on the row**, and the product imports:

- `us_affiliate_url` that is not an Amazon.com link. If it looks like an
  Amazon.in / .co.uk / .de link the warning says so, so it can be moved to
  `india_affiliate_url` or `global_affiliate_url` if that is what it was.
- Any **editable text** longer than its limit (`why_we_recommend` 1,000,
  `full_description` 8,000, `short_description` 500, …). The text is not cut —
  it is left out whole, and the row says so. Shorten it in the sheet and
  re-import that row to bring it in.
- A **number stored at spreadsheet precision** (`4.5000000000000000`,
  `1299.000000000000`). It is compacted to the number it is (`4.5`, `1299`);
  a number too long for its column is left out and named. A numeric cell never
  refuses a product.
- A **number cell holding text with no number in it** (`rating` =
  "Rated four and a half out of five", `current_price` = "free"). The cell is
  left out and named on the row; the product still imports, with that column
  honestly empty. A cell holding ONE number plus labels ("Rated 4.5 out of 5",
  "$1,299.00 (approx.)") is read as that number.

Identity fields are not on that list: a row with no name, category or ASIN is
still refused, because no warning makes it that product.

## A product you deleted comes back when the file asks for it (2026-11-30)

The panel's delete is a **soft** delete: the product leaves the catalogue but its
row — the id, the media, the history — stays in the bin. If a file names that
product again (same slug, or same ASIN), the import **restores it in place**:
the same URL, the same id, updated with the row's data, and the row says
`restored "…" — it was in the deleted bin`. Preview shows this as
*Would update in place* and writes nothing until Apply.

A **permanently purged** product has no row left; the file re-creates it under
the **same URL** (never `slug-2`) and clears the purge record, again named on the
row.

What the old refusal protected against still holds: the importer never brings a
deleted page back under a *different* address.

## Every link in a gallery cell is its own image (2026-11-30)

`gallery_images` may name several images in one cell — pipe, comma, semicolon,
newline or space. The importer reads **each link separately**, downloads each
one, and stores each one.

The failure this replaces: the download scanner read from `https://` to the next
space as a single "link", so a cell of four pipe-joined links looked like *one*
link. It took the first file id, rewrote the whole cell to that one local path,
and the product ended up with a single image while the sheet held four — with no
warning, because from the importer's point of view nothing had been refused.

Two spellings are handled because spreadsheets produce both:
`&id=` and the HTML-escaped `&amp;id=`. The `;` in `&amp;` is part of the link,
never a separator.

## A row with no key, naming a product that is already here (2026-11-30)

Two of the owner's rows carry no `asin`, no `us_asin`/`india_asin`, and no
affiliate URL of their own — but their titles are already in the catalogue. The
importer used to refuse them ("a product with this title already exists … give
the row an asin"), which asked him to add a column his spreadsheet does not
have for those two products, every time he re-imported.

Such a row is now an **update of the product it names**:

- one page, the same URL — never a `-2` duplicate;
- only the cells the row actually supplies are written; the product's stored
  **ASIN and affiliate URL are kept** (an absent cell never erases them);
- the row says what happened: *"this row has no asin, so it was matched to the
  existing product "…" by title — updated in place, no duplicate page
  created; its stored asin and affiliate URL were kept"*.

The protection still holds where it matters: a row that brings **its own**
identity — an asin the catalogue does not know, or an affiliate URL of its own —
can stand alone, so a shared title still refuses. There, picking one of the two
listings to overwrite would be inventing data.

## A busy Google is not a broken file (2026-11-30)

One of his gallery links came back `HTTP 503`. The link stayed unfetched, so a
perfectly good row was refused for "an external absolute URL" — the panel asked
him to fix an image Google had simply been too busy to serve.

Transient answers (`408`, `425`, `429`, any `5xx`, a dropped connection, a
timeout) are now asked again, up to three attempts with a short backoff. An
answer that will not change — `403`, `404`, an HTML page instead of an image, a
file over the size limit, a host that is not allowed — is reported on the first
attempt, with the same sentence as before.

## "Stored in media" and "on the page" are two different questions (2026-11-30)

`GET /api/version` now reports both, because the owner hit exactly the gap:

- `images.missingCount` — files the catalogue names that are not on disk;
- `images.withMultipleImages` / `images.maxImagesOnOneProduct` — how many
  products hold **more than one** image, and the most any one holds. A
  catalogue where every product holds one image is a data problem, not a file
  problem, and it must not look healthy;
- `mediaStorage.serveCheck` — one image the catalogue really references, run
  through the *same* decision the `/api/uploads/[filename]` route makes
  (containment, extension, and a byte-level check that the file is the image its
  name claims). `ok: false` there means every imported image is invisible in a
  browser even though it is on disk.

The serving decision moved out of the route into `src/lib/media-serve.ts` so the
route, the panel and the guard tests cannot disagree about it.

## Publishing: "top" is a garment before it is a claim (2026-11-30)

A pyjama set could not be published:

> ❌ A description makes a superlative claim ("A two-piece sleep set with a
> short-sleeve button-down top and boxer shorts in a …")

Nothing in that sentence claims to be the best — "top" is the top half of the
pyjamas. The publish gate matched the bare word, so **every garment row with a
top in it** (tops, tank tops, crop tops, tops in a two-pack) was refused
publication, and the display gate would also have deleted the sentence from the
page and the word from a generated title.

"Top" now counts as a superlative only when it is used as one: `top-rated`,
`top-tier`, `top-of-the-line`, `top pick`, `top choice`, `top seller`, `top 10`.
"Best", "best-sounding", "ultimate" and "number one" are unchanged — they still
refuse publication without a comparative `test_method` that names the products
compared.

## Refusals you will see (never silent)

- Unknown category: `Unknown category "<cell>" — create it in the admin first
  (importers never auto-create categories)` — fix the cell to an exact Name
  from this guide; do NOT create a new category to absorb it.
- A price **range** (`^₹999 – ₹1,999`): the importer will not pick one end
  of two prices — put the single price you want in the cell.
- Sample rows (`Sample Product` / `Sample Category`) are refused outright.
- `image_source` junk (anything not one of `owner-photographed`,
  `owner-generated`, `supplier-permissioned`) normalizes to empty =
  UNVERIFIED — the row still imports, flagged for review.

## What the buy button calls the shop (owner ruling, 2026-11-30)

The panel on a product page used to print the link, not the shop:

    RETAILER
    Shop at link.amazon

"Retailer" is gone, and an Amazon short link (`link.amazon/…`, `amzn.to/…`,
`a.co/…`) is now named by the storefront its column stands for — the India
column says **amazon.in**, the global column says **amazon.com** — with a line
saying it opens Amazon's shortened link. A URL that names its marketplace keeps
its own name (`amazon.co.uk` stays `amazon.co.uk`), and a link to a different
shop still reads as that shop.

To overrule the wording, use **Products → [product] → Affiliate → Store name**
(one per destination: Global and India). Leave it empty and the panel derives
the name. Whatever you type is shown to shoppers exactly as written, so type
`amazon.com`, not a sentence.

The spreadsheet has no column for this on purpose: a re-import never changes it.
Set it in the admin once and it stays.
