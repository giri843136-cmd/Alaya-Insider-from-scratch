# Final import file — what to upload, and what it deliberately leaves out

**File to upload:** `product-research/alaya-products-final.csv` — 86 products, 15 columns.
**Companions:** `alaya-affiliate-links.csv` (the tagged links), `alaya-brands-to-create.csv` (66 brands), `AFFILIATE-LINKS.md` (clickable).

Verified against the site's own importer: **86 rows, 0 errors, 0 warnings, 0 unknown columns.**

---

## 1. Upload it here

Admin → Products → Import CSV. Rows land as **drafts**; nothing goes live until you publish.
If your build has the Amazon panel, the same file works there.

## 2. What each column does

| Column | Filled? | Notes |
|---|---|---|
| `name` | yes | Alaya's own title, not the Amazon listing title |
| `category` | yes | one of the 15 departments' sub-categories, **all verified present in the database** |
| `brand` | **blank — on purpose** | see §3 |
| `short_description` | yes | one sentence, plain |
| `why_we_recommend` | yes | the reason it earns a place, plus one honest caveat |
| `best_for`, `pros`, `cons`, `buying_advice` | blank | optional; the product page hides empty sections. I will not invent them |
| `tags` | yes | category + brand slugs, for search |
| `india_asin` | yes | 86/86 — this is what builds the buy link |
| `us_asin` | blank unless verified | only 1 ASIN (`B005FYNT3G`) is confirmed identical on amazon.com |
| `status` | `draft` | flip to `published` in admin when you are happy |
| `seo_title`, `seo_description` | yes | written, not scraped |

## 3. Why the brand column is empty

The importer **refuses** a brand that does not exist, and never creates one. Your database has five brands (Muji, Aesop, Le Creuset, Bang & Olufsen, Away) and the catalogue needs 66 more. A file naming them would be rejected row by row.

So: this file imports clean **today** with brand blank. `alaya-brands-to-create.csv` lists the 66 in the order you would want them. Create them in Admin → Brands, and say the word — I will regenerate the file with the brand column filled. That is a one-command change on my side.

## 4. Why there are no images — and why I cannot add them

Two hard walls, and it is important you know both:

1. **The importer refuses an off-site image URL** (`primary_image "https://…" is an off-site absolute URL — refused`). It only accepts a path inside your own `public/` folder.
2. **Amazon's Operating Agreement does not let you store or hotlink their images.** Product images come from the Product Advertising API (or SiteStripe) at render time, with attribution — not from a CSV, not from the CDN, not copied into your media library. A CSV full of `m.media-amazon.com` links would be the single fastest way to lose the Associates account.

So each product imports with no image and shows your placeholder until one exists. Two legitimate routes:

- **Owner photography** — your own shots, uploaded to `public/`, then `primary_image` points at them.
- **Product Advertising API** — fetch image, title and price live at render time, which is also the compliant way to show price and rating at all.

`product-research/internal/image-sources.csv` holds the CDN URL per ASIN **as a finding aid for whoever shoots or fetches the image**. It is not an upload list and must never be pasted into a product row.

## 5. No price, no rating, no review count — deliberately

Amazon forbids caching price or rating except via the API with a short refresh window. Those columns are not in the file. The 4.0★ / 1,000-review filter was applied **at selection time**; the evidence (rating, count, price, date, source URL) is in `internal/verification.csv`, which is never imported.

## 6. Commission

The file carries ASINs, not links; the site builds `https://www.amazon.in/dp/<ASIN>?tag=alayainsider-21` at render time. The identical links are in `alaya-affiliate-links.csv` for your own use. A test fails the build if any product ever renders without a tag.

## 7. What is in the 74

| Department | Rows |
|---|---|
| Electronics & Computing | 32 |
| Home, Furniture & Kitchen | 10 |
| Fashion & Apparel | 9 |
| Automotive & Mobility | 8 |
| Luggage & Travel | 7 |
| Beauty & Personal Care | 5 |
| Garden, Patio & Outdoor Living | 4 |
| Toys & Games | 3 |
| Appliances & Climate | 2 |
| Health & Wellness | 2 |
| Tools, Home Improvement & Industrial | 2 |
| Sports & Outdoors | 1 |
| Arts, Crafts & Sewing | 1 |

Collectibles, Art & Handmade and Party, Seasonal & Gifts have no rows: Amazon India
has no usable bestseller node for either (party supplies returns an empty page).

Most departments are thin. That is the honest state of the research, not a formatting problem: the remaining rows need more reading, and the reading cannot be faked.
