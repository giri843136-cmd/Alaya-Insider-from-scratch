# AliExpress → Alaya Insider: the step-by-step

For the owner. Assumes the Admitad ad space exists and shows an **affiliate
link** like the one on screen.

Your current deeplink base:

```
https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/
```

---

## Step 0 — what has to be true before anything else

| Need | Where |
| --- | --- |
| The **feed file** (CSV) for AliExpress WW | Admitad → Tools → **Product feeds** |
| Your **deeplink base** (above) | the screen you already have |
| A **destination category** that already exists | Admin → Categories |
| Nothing for brands | a brand named in your file is created and reported |

The importer never creates a **category** — a row pointing at one that does not
exist is refused, and that is the only hard stop. A **brand** named in your file
is created on import and listed in the run report, so you do not have to create
it first. Everything else is optional.

---

## Step 1 — get the CSV out of Admitad

1. Admitad → **Tools** → **Product feeds** (feeds.admitad.com).
2. Pick the **AliExpress WW** campaign.
3. Create a feed: format **CSV**, fields — at minimum `name`, `url`, `price`,
   `currencyId`, `vendor`, `picture`, `description`, `param`.
4. Copy the feed URL or download the file. It is often a `.zip`: **unzip it
   first**. Both `.csv` and `.xml` are read — the export link's `&format=`
   decides which you get, and the converter works it out from the file.

> If the feed's `url` column holds `aliexpress.com/item/...` pages rather than
> deeplinks, that is normal — step 3 fixes it.

---

## Step 2 — put the file somewhere both of us can reach

Either keep it on your machine for step 3, **or** upload it to Google Drive
(any folder) and tell me the file name. With the file in Drive I run steps 3–4
and hand you the finished import CSV plus the image sheet.

---

## Step 3 — convert it

On the machine that has the repo:

```
npm run import:admitad -- ali-express-feed.csv \
  --department "Home & Kitchen" \
  --category "Storage & Organisation" \
  --deeplink-template "https://rzekl.com/g/gf807z8tar55b15ccae6312b8f391a/" \
  --out alaya-import.csv \
  --images images-to-review.csv \
  --limit 200
```

- `--department/--category`: an existing path. Rows with no mapping are skipped.
- `--limit 200`: import a curated batch, not the whole 10,000-row feed.
- `--deeplink-template`: every raw product page becomes a link that pays.
- Repeat for another category with a different `--category` and `--out`.

---

## Step 4 — read the report before importing anything

```
  rows read                2000
  rows written              200
  rows skipped             1800
  images to review          200
  links that earn nothing     0
  deeplink base        https://rzekl.com/g/gf807z8tar…

  Skipped, by reason:
     1800  no placement — no category mapping for this row
```

- **links that earn nothing must be 0.** If it is not, the template is wrong.
- **images to review** is the count of supplier photos that were deliberately
  *not* imported (see step 6).
- **brands** are printed below the counts — create them, or blank that column.

---

## Step 5 — create what the report asked for

Admin → **Categories**: create the destination if it does not exist yet.
Admin → **Brands**: create the brands the report listed.

Nothing is imported yet, so you can take your time.

---

## Step 6 — images (the rule that decides this step)

A listing image is Program Content and **must not be stored without
permission**. Two honest options, and the converter has a switch for each:

- **The brand has permitted it** (ChicMe: yes, as of 2026-12-03) → add
  `--supplier-images`. Each row then carries `primary_image` (the supplier URL)
  and `image_source = supplier-permissioned`, and the site's import downloads
  each photo ONCE into its own media library and stores the local
  `/api/uploads/…` path. Nothing stays hot-linked; the permission is recorded.
  It copies at most 400 images per run, so a big file takes a few runs.
- **No permission** → leave the switch off. Products import with no image and
  the URLs are listed in `images-to-review.csv` for you to sort out later.

Do not pass `?fetchImages=0` when importing a permissioned file, or every row
is (correctly) refused for carrying an external image.

---

## Step 7 — import

1. Admin → **Import**.
2. Upload `alaya-import.csv`.
3. Read the **dry run**: every row error and dropped field is listed there.
   Nothing has been written yet.
4. Import. Products land as **drafts**.

---

## Step 8 — write, then publish

The feed cannot give you `why_we_recommend`, `pros`, `cons` or a verdict, and
inventing them is worse than not publishing. Open each draft, write two or
three honest sentences, set the image, then publish.

A published AliExpress product should read:

> 🌍 **SHOP ALIEXPRESS** · Worldwide
> Shop on AliExpress (paid link)

If it says `ad.admitad.com` or `rzekl.com` instead, the **Store name** field is
empty — set it to `AliExpress`.

---

## A second shop (ChicMe, or any other Admitad campaign)

Same nine steps, three differences: the export link (`&feed_id=` differs), the
store label, and the deeplink base — **one base per ad space**, so copy the
affiliate link from that campaign's ad space rather than reusing the AliExpress
one.

```
npm run import:admitad -- chicme-feed.xml \
  --department "Fashion" --category "<existing Fashion category>" \
  --store-label "ChicMe" --cta-label "Shop on ChicMe" \
  --deeplink-template "<ChicMe ad-space affiliate link>" \
  --out alaya-chicme.csv --images chicme-images-to-review.csv --limit 200
```

## Step 9 — spot-check one product live

Open one published product on the site and click the buy button. It should land
on the AliExpress product page, and Admitad should record a click within a
minute. If it lands on the campaign home page, the `?ulp=` part was lost — tell
me and I will trace it.

---

## What I do from my end, if you hand me the file

Put the feed CSV (or its `.zip`, or a Drive upload) in reach and I will:

1. run the converter with your deeplink base;
2. send back `alaya-import.csv` + `images-to-review.csv` + the run report;
3. tell you exactly which categories and brands need creating first;
4. re-run for the next category.

I cannot log into Admitad or your admin panel, so **the import itself is one
click you make** — Admin → Import → upload. Nothing about that step is
automatable from here without storing your credentials, which I will not do.
