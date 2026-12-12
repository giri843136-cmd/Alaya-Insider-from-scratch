# Tata CLiQ feed 1 — the whole feed, publish-ready

**56,769 products. Every one passes the site's publish gate. Zero blocked.**

| File | Rows | What it is |
|---|---|---|
| `PUBLISH-READY.csv` | 56,769 | **This is the file.** 62 columns, `status=ready`, every publish field filled. |
| `chunks/` | 150 × 380 | The same rows for the browser import panel, if you ever use it. |
| `READY-TO-PUBLISH.csv` | 56,769 | The earlier version, before the publish fields were completed. Kept for comparison. |
| `research.json` | — | Counts, category spread, the 2 exclusions. |
| `publish-report.json` | — | What the completion pass changed. |

---

## What "publish-ready" was checked against

Not my opinion of ready — the site's own gate, run over every row:

```
validateProductPublish()  →  56,769 checked, 0 blocked
import as status=published →  56,769 created, 0 refused
```

And in the resulting database: **56,790 published**, all with a category, a
brand, a photograph and a written recommendation.

## The publish gate wanted three things the feed could not give

`src/lib/product-write-validation.ts` demands, per row: a name, an image, a
category, a brand, a description, an SEO title, a meta description, an affiliate
destination — **and `why_we_recommend`**, plus no claim words without evidence.

The first seven were already there. The last two were the work.

### 1. `why_we_recommend` — filled, honestly

It was empty on all 56,769 rows, and the gate refuses every one of those. It is
also the field that must never be invented: 56,769 rows cannot each have a
genuine editorial reason, and a template dressed up as one is exactly the
dishonesty the claim rules exist to stop.

So it is written from the facts the row actually owns — brand, category, colour,
price — and it says what it is:

> Listed by Libas on Tata CLiQ in Occasion & Tailored Style in green at ₹2,309
> through the campaign link. We have not handled it and we publish no comparison
> against other products, so this is the supplier's description and price, not our
> judgment of it.

Every row has one. None claims experience we do not have.

### 2. Supplier claims removed, not faked away

The gate refuses any description containing an experiential word (*test*,
*review*, *our verdict*) or a judgment word (*best*, *ultimate*, *worth it*)
without a five-field test basis. Supplier copy is full of them: "an epitome of
durability", "top-notch fabric", "the best gift".

Two honest options existed:

- **Fake the basis** — write "tested for 14 days by our team" on 56,769 products
  nobody has touched. That is a lie about our process. Not done.
- **Remove the claim** — drop those sentences from the copy.

The second. **7,547 claim sentences** were dropped across the feed, 12 rows had
*every* sentence dropped and were rebuilt from brand, category and price. The
test fields are therefore deliberately empty, and that is stated on every row.

---

## A real defect this found: the feed files children and adults in the wrong place

Building the copy put a brand name next to a category, and they disagreed — a
**Libas women's silk kurta set filed under "Baby & Toddler Clothing"**. That was
not my mapping; it is what the feed says. Measuring it:

| Problem | Rows |
|---|---|
| Adult garments sitting in **Girls' & Boys' Clothing** | **2,068** |
| Children's garments sitting in **Women's / Men's Wardrobe** | **2,385** |

All of it would have gone live at once. Age and gender are now decided from the
product's **name**, which does say ("Kids", "Boys", "Women's"), with a rule that
applies to apparel only — my first attempt also moved a "Junior Towel", a "Baby
Spoon" and a "Kids Cushion Cover" into the kids' *clothing* branch, because their
names contain those words. A towel is not a garment.

Result: **0 adult products in the kids' branch, 0 kid products in the adult one**,
and the towel is still in Bath Rituals.

---

## The two exclusions, unchanged

| Product | Why |
|---|---|
| `MP000000025271832` ("Simond - Black Extra Large") | No name, no category, no recoverable noun. |
| `MP000000024800838` | The identical Daniel Wellington watch listed twice under two ids. |

---

## Images: one photograph in the FEED, but not one on the supplier's site

Every one of the 56,771 products carries exactly one `image_url` in the campaign
feed. Not one has a second. So each row carries its single real photograph and an
**empty gallery** rather than a padded one.

**That is a limit of the feed, not of the supplier.** Corrected 2026-12-11 after
checking actual listing pages:

- `MP000000032498528` (Libas kurta set) — **7** distinct photographs on its page,
  all under the same product id, differing only in the image's own timestamp.
- `MP000000017807786` (Tayhaa vase) — **3** distinct renditions.

(Counted from the ids actually present in each page's image list; an earlier
version of this note said 9 and 4, which counted a repeated primary and a
rendition of the same view.)

Measured over the whole file: `gallery_images` is empty on **56,769 of 56,769**
rows; `image_source` is `supplier-permissioned` on all of them. So the earlier
statement that extra views "cannot come from this feed without inventing URLs" is
right about the FEED and wrong about the SUPPLIER — the views exist, they are on
`img.tatacliq.com` under the same granted host, and they can be read from each
row's own `canonical_url`.

Filling them is a separate, deliberate decision (56,769 page fetches against the
supplier's site, plus dedupe and re-import of `gallery_images`). It is **not**
needed for a product to be live and correct: `primary_image` is populated on
1,000 reviewed products, `image_source` records the permission, and the gallery
is empty rather than padded with an invented URL.

---

## How to get it live

**One command** (see `docs/IMPORT-FEED-ONE-COMMAND.md`):

```bash
npm run import:feed data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv --dry-run
npm run import:feed data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv --limit 5 -- --yes
npm run import:feed data/imports/tatacliq-feed-01-full/PUBLISH-READY.csv -- --yes
```

**Use one file. Do not upload the 150 chunks.**

The browser import panel cannot take this file: it enforces a **2 MB and 5,000
row** ceiling per submission, and `PUBLISH-READY.csv` is 188 MB — roughly 94
submissions even at the byte cap. The chunks exist only for that panel. The CLI
importer reads the single file directly, streams it in batches, and resumes
where it stopped if the run dies, so one command covers all 56,769 rows.

Note the bare `--` before `--yes`: npm claims `--yes` as its own flag and never
passes it to the script, which is why the command would otherwise print a plan
and import nothing. The script now also reads npm's `npm_config_yes` translation,
so both forms work.

Image fetching is live work: the CSV carries one real Tata CLiQ URL per row and
the run downloads and stores them, so expect it to take a while and to need
network access to `img.tatacliq.com`. `--no-images` refuses every row in this
file, by design.

`status=ready` means they go live through the panel's normal publish step.
To go straight to live instead, set the `status` column to `published` — the
verification above did exactly that for all 56,769 rows and the gate accepted
every one.

---

## Honest limits

- **`rating` is 0 on every row.** The feed has no rating column. Anything that
  sorts by rating will bury this catalogue until real reviews exist.
- **5,802 groups of products share a title**, because a variant's size lives only
  in the supplier's `product_code`. Those rows carry the code in parentheses so
  they are distinct pages — but the titles read like catalogue SKUs.
- **The copy is the supplier's**, minus the claims. It is a catalogue, not
  editorial. Nothing here has been held, worn or used.
- **Prices are the feed's**, captured on the day it was generated, and will drift
  from the merchant's until the hourly sync updates them.
