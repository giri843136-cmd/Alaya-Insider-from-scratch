# FINDINGS — IMAGE PROVENANCE AUDIT (UNIT J item 1, 2026-09-26)

Method: every file under `public/images` hashed (SHA-256) and JPEG-parsed for
dimensions + EXIF (Make/Model/Software/DateTime/Copyright/Artist). No file was
modified, moved, or deleted. Verdict rule (owner-directed): camera Make+Model
in EXIF is the strongest signal of an original photograph; anything without it
is **UNVERIFIABLE and treated as SUSPECT, not clean**. Where metadata or the
path itself carries listing/stock evidence, it is named.

Headline findings before the table:

1. **`public/images/og-default.jpg` is byte-identical to `public/images/products/muji-aroma-diffuser.jpg`** (SHA-256 `0afece58…`, 64,522 bytes) — the minted share card is a straight copy of a product image.
2. **Three category images carry Dreamstime copyright EXIF** (third-party stock library): `computers.jpg`, `gifts.jpg`, `lifestyle-wellness.jpg`. One more carries a Kaboompics artist tag: `desk-office.jpg`. These are **evidence of third-party stock origin** — lawful only under the library licence, and they fit none of the three lawful provenance values unless recorded as supplier-permissioned.
3. **Two camera originals exist**: `weekend-essentials.jpg` (Apple iPhone 15 Pro, Lightroom 10.4.2 iOS, DateTimeOriginal 2025:07:15) and `fragrance.jpg` (Fujifilm X-T4; Make tag empty, Model tag present). The rest of the library has NO camera identity.
4. **29 files are exactly 1408×768** — the standard SDXL/GenAI output bucket. Uniform dimensions across unrelated subjects (fashion, kitchen, travel…) is **generation evidence**, not photography evidence.
5. **Two files are WEBP data wearing a .jpg extension** (`haircare.jpg`, `aesop-hand-balm.jpg`) — re-encoding/mislabelling evidence, and browsers must sniff content-type.
6. **`muji-humidifier.jpg` — the source of the served share card — carries a 74-byte EXIF stub with no Make/Model/Software/DateTime**: metadata stripped at some point in its history. Unverifiable → suspect. Its 2000×2000 square is a listing-catalogue convention.

## The 69-file table

| file | dimensions | EXIF | camera evidence | origin verdict (evidence) |
|---|---|---|---|---|
| categories/accessories.jpg | 1408×768 | none | — | SUSPECT — 1408×768 generation bucket, no provenance |
| categories/audio.jpg | 642×350 | none | — | SUSPECT — unverifiable, arbitrary web-size |
| categories/bags.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/beauty-tools.jpg | 2000×2000 | stub (no tags) | — | SUSPECT — EXIF stripped |
| categories/beauty-wellness.jpg | 480×320 | stub (junk res tags) | — | SUSPECT — unverifiable |
| categories/beauty.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/bedroom.jpg | 1376×768 | none | — | SUSPECT — near-bucket size |
| categories/body-care.jpg | 750×937 | none | — | SUSPECT — unverifiable |
| categories/carry-on.jpg | 1000×1500 | none | — | SUSPECT — unverifiable |
| categories/co-ords.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/computers.jpg | 800×800 | YES | no camera | **STOCK** — `Copyright=Olga Proniaeva \| Dreamstime.com` |
| categories/decor.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/desk-office.jpg | 500×750 | YES | no camera | **STOCK** — `Artist=KAROLINA GRABOWSKA / KABOOMPICS` |
| categories/dresses.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/electronics.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/everyday-essentials.jpg | 550×288 | stub (junk res tags) | — | SUSPECT — unverifiable |
| categories/fashion.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/fitness.jpg | 600×400 | none | — | SUSPECT — unverifiable |
| categories/fragrance.jpg | 1184×1776 | YES | **Fujifilm X-T4** (Model tag; Make empty) | CAMERA-ORIGINAL — only strong camera evidence besides weekend-essentials |
| categories/furniture.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/gifts.jpg | 800×533 | YES | no camera | **STOCK** — `Copyright=Galih Wisnu \| Dreamstime.com` |
| categories/haircare.jpg | n/a | — | — | SUSPECT — **WEBP bytes with .jpg name** |
| categories/headphones.jpg | 564×848 | none | — | SUSPECT — Pinterest-class dimensions |
| categories/home-tech.jpg | 780×438 | none | — | SUSPECT — unverifiable |
| categories/home.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/kitchen.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/lifestyle-wellness.jpg | 800×449 | YES | no camera | **STOCK** — `Copyright=Volodymyr Semeniuk \| Dreamstime.com` |
| categories/lifestyle.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/lighting.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/living-room.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/luggage.jpg | 1366×2048 | stub (no tags) | — | SUSPECT — EXIF stripped |
| categories/makeup.jpg | 140×105 | none | — | SUSPECT — thumbnail-class size |
| categories/organization.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/outdoor-living.jpg | 900×1350 | none | — | SUSPECT — unverifiable |
| categories/packing.jpg | 282×188 | none | — | SUSPECT — thumbnail-class size |
| categories/phone-accessories.jpg | 613×350 | none | — | SUSPECT — unverifiable |
| categories/self-care.jpg | 1261×1645 | stub (no tags) | — | SUSPECT — EXIF stripped |
| categories/shoes.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/skincare.jpg | 500×750 | stub (junk res tags) | — | SUSPECT — unverifiable |
| categories/smart-home.jpg | 500×386 | stub (junk res tags) | — | SUSPECT — unverifiable |
| categories/tops.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/travel-accessories.jpg | 1600×1600 | stub (no tags) | — | SUSPECT — EXIF stripped |
| categories/travel-bags.jpg | 1074×716 | none | — | SUSPECT — unverifiable |
| categories/travel-tech.jpg | 1600×901 | stub (junk res tags) | — | SUSPECT — unverifiable |
| categories/travel.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| categories/wearables.jpg | 896×1344 | none | — | SUSPECT — unverifiable |
| categories/weekend-essentials.jpg | 1024×771 | YES | **Apple iPhone 15 Pro**, Lightroom 10.4.2 (iOS), 2025:07:15 | CAMERA-ORIGINAL — the one verifiable owner photograph |
| categories/workwear.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| og-default.jpg | 1408×768 | none | — | SUSPECT — **byte-identical to muji-aroma-diffuser.jpg**; generation bucket |
| products/aesop-body-cleanser.jpg | 2048×1536 | stub (junk res tags) | — | SUSPECT — EXIF stripped |
| products/aesop-cleanser.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| products/aesop-hand-balm.jpg | n/a | — | — | SUSPECT — **WEBP bytes with .jpg name** |
| products/aesop-hand-wash.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| products/away-carry-on.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| products/away-everywhere-bag.jpg | 2560×2560 | none | — | SUSPECT — unverifiable |
| products/away-toiletry-bag.jpg | 2000×2000 | stub (no tags) | — | SUSPECT — EXIF stripped, listing-square |
| products/bo-beoplay-ex.jpg | 600×438 | none | — | SUSPECT — press-shot-class size |
| products/bo-beoplay-h95.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| products/bo-beosound-a1.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| products/le-creuset-dutch-oven.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| products/le-creuset-mills.jpg | 402×1057 | stub (no tags) | — | SUSPECT — EXIF stripped |
| products/le-creuset-mug.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| products/le-creuset-skillet.jpg | 140×140 | none | — | SUSPECT — thumbnail-class size |
| products/muji-aroma-diffuser.jpg | 1408×768 | none | — | SUSPECT — generation bucket; **serves as og-default.jpg** |
| products/muji-bed-sheets.jpg | 928×1152 | none | — | SUSPECT — unverifiable |
| products/muji-desk-lamp.jpg | 500×666 | stub (junk res tags) | — | SUSPECT — unverifiable |
| products/muji-humidifier.jpg | 2000×2000 | stub (74-byte, no tags) | — | SUSPECT — EXIF stripped, listing-square; **source of the served share card** |
| products/muji-travel-organizer.jpg | 1408×768 | none | — | SUSPECT — generation bucket |
| products/muji-tumbler.jpg | 225×225 | stub (junk res tags) | — | SUSPECT — thumbnail-class size |

Tally: 2 camera-original · 4 third-party-stock (3 Dreamstime + 1 Kaboompics) · 63 SUSPECT (unverifiable — no camera identity, no recorded source).

Nothing was deleted. The four stock files are not automatically a policy
breach (a Dreamstime/Kaboompics licence is lawful) — but the licence is not
recorded anywhere, and under the standing provenance rule they are
UNVERIFIED until the owner records `supplier-permissioned`. The generation
bucket and web-format evidence is circumstantial, not proof — which is
exactly why the standing rule records provenance going forward instead of
asking this question again.

## Exposure estimate (UNIT J item 4)

**All 20 live products display an image whose provenance is unrecorded —
20 of 20.** Evidence: the live `/api/products?flat=true` rows carry 20/20
site-local `primary_image` paths; no `image_source` column existed before
this unit; the `media` table holds no rows for them; no repo or ledger
record names where any of the 20 files came from. Under the owner's rule
(unrecorded = suspect rather than clean), the honest exposure number is 20.

## og-default.jpg watch (UNIT J item 5 — report only)

Owner is preparing an exact 1200×630 replacement outside the repo. Watched
during this session: prod still serves 65,043 bytes / 1408×768 / EXIF
present / `og:image` + `twitter:image` referencing it. Re-verify on the
owner's signal: served file must be 1200×630, carry no EXIF, and both meta
properties must reference it.

## UNIT K (2026-09-26) — close the image risk; report-first, nothing deleted

### K1 — the four files carrying third-party metadata (exact strings, re-extracted verbatim this session)

- `public/images/categories/computers.jpg` (95,136 bytes) — EXIF Copyright: `Olga Proniaeva | Dreamstime.com`. No asset ID in metadata. Site: Dreamstime — a PAID-licence library; no free-by-default class. Unless the owner holds a purchased Dreamstime licence for this specific image, the lawful-use basis is NOT recorded; the credit format Dreamstime expects is `© Name/Username | Dreamstime.com`, and attribution does NOT substitute for a licence. Owner confirmation needed in one minute: licence held yes/no.
- `public/images/categories/gifts.jpg` (34,039 bytes) — EXIF Copyright: `Galih Wisnu | Dreamstime.com`. No asset ID in metadata. Same Dreamstime position as above. Licence held yes/no?
- `public/images/categories/lifestyle-wellness.jpg` (35,987 bytes) — EXIF Copyright: `Volodymyr Semeniuk | Dreamstime.com`. No asset ID in metadata. Same Dreamstime position as above. Licence held yes/no?
- `public/images/categories/desk-office.jpg` (19,023 bytes) — EXIF Artist: `KAROLINA GRABOWSKA\nKABOOMPICS`. No asset ID in metadata (her photos are all on kaboompics.com; the Artist tag is the identification). Site: Kaboompics — free library, ONE licence (Standard, with some images marked Editorial Use Only): commercial use allowed, "Attribution is not required, but always appreciated"; NOT allowed: selling/redistributing unmodified images as stock/digital downloads/prints, AI training. Website decorative use fits the Standard License; note "Editorial Use Only" photos exist on the platform and are per-image marked. No licence document is held in the repo — owner confirmation still worthwhile: downloaded from kaboompics.com yes/no.

No file was deleted or altered. Dreamstime terms verified live at dreamstime.com/terms; Kaboompics at kaboompics.com/page/license-and-faq (fetched this session).

### K2 — the 1408×768 bucket (29 files) and where each is displayed

Usage map from `data/alaya.db` (product rows incl. soft-deleted, categories, collections, articles, brands, media). Risk class differs: a product-page image sits beside a buy link (Program Content adjacent, higher exposure); a category banner is decorative navigation chrome. NOTE the local/prod divergence: 9 of these files ARE on live prod product pages today while their local rows are soft-deleted (prod restored the 2026-09-24 incident rows; the local Sep-21 snapshot shows them archived).

| file | displayed on | local row status | risk class |
|---|---|---|---|
| categories/fashion.jpg | category banner (main) fashion — + homepage tile (featured=1, 0 products) | featured main | banner + homepage tile, page empty |
| categories/lifestyle.jpg | category banner (main) lifestyle — + homepage tile (featured=1, 0 products) | featured main | banner + homepage tile, page empty |
| categories/beauty.jpg | category banner (main) beauty | has published products | banner, live page |
| categories/electronics.jpg | category banner (main) electronics | has published products | banner, live page |
| categories/home.jpg | category banner (main) home | has published products | banner, live page |
| categories/travel.jpg | category banner (main) travel | has published products | banner, live page |
| categories/accessories.jpg | category banner (sub, fashion child) | 0 published products | banner, empty sub-page |
| categories/bags.jpg | category banner (sub, fashion child) | 0 published products | banner, empty sub-page |
| categories/co-ords.jpg | category banner (sub, fashion child) | 0 published products | banner, empty sub-page |
| categories/dresses.jpg | category banner (sub, fashion child) | 0 published products | banner, empty sub-page |
| categories/shoes.jpg | category banner (sub, fashion child) | 0 published products | banner, empty sub-page |
| categories/tops.jpg | category banner (sub, fashion child) | 0 published products | banner, empty sub-page |
| categories/workwear.jpg | category banner (sub, fashion child) | 0 published products | banner, empty sub-page |
| categories/decor.jpg | category banner (sub) | 0 published products | banner, empty sub-page |
| categories/furniture.jpg | category banner (sub) | 0 published products | banner, empty sub-page |
| categories/kitchen.jpg | category banner (sub) | 0 published products | banner, empty sub-page |
| categories/lighting.jpg | category banner (sub) | 0 published products | banner, empty sub-page |
| categories/living-room.jpg | category banner (sub) | 0 published products | banner, empty sub-page |
| categories/organization.jpg | category banner (sub) | 0 published products | banner, empty sub-page |
| og-default.jpg | UNREFERENCED in DB — serves as the SITE SHARE CARD on every index page's og:image (TASK 8) | n/a | share card, off-page exposure |
| products/aesop-cleanser.jpg | product page (local row archived/deleted; PROD LIVE as aesop-parsley-seed-cleanser) | prod: live | PRODUCT PAGE beside buy link |
| products/aesop-hand-wash.jpg | product page (local archived; PROD LIVE aesop-resurrection-hand-wash) | prod: live | PRODUCT PAGE beside buy link |
| products/away-carry-on.jpg | product page (local archived; PROD LIVE away-carry-on) | prod: live | PRODUCT PAGE beside buy link |
| products/bo-beoplay-h95.jpg | product page (local archived; PROD LIVE bang-olufsen-beoplay-h95) | prod: live | PRODUCT PAGE beside buy link |
| products/bo-beosound-a1.jpg | product page (local archived; PROD LIVE bang-olufsen-beosound-a1) | prod: live | PRODUCT PAGE beside buy link |
| products/le-creuset-dutch-oven.jpg | product page (local archived; PROD LIVE le-creuset-dutch-oven) | prod: live | PRODUCT PAGE beside buy link |
| products/le-creuset-mug.jpg | product page (local archived; PROD LIVE le-creuset-stoneware-mug) | prod: live | PRODUCT PAGE beside buy link |
| products/muji-aroma-diffuser.jpg | product page (local archived; PROD LIVE muji-aroma-diffuser) — also IS og-default.jpg byte-for-byte | prod: live | PRODUCT PAGE beside buy link + share card |
| products/muji-travel-organizer.jpg | product page muji-travel-organizer-set | alive locally + prod | PRODUCT PAGE beside buy link |

No 1408×768 file appears on a collection or an article. Zero-collection/zero-article usage is itself the finding for the product files: the bucket is concentrated exactly on product pages and category chrome.

### K3 — J3 claim corrected

The 2026-09-26 ledger line and the script both said "the byte-identity exposure is ZERO by construction". WRONG as stated — a byte-identity check detects an exact copy and CANNOT detect a resized, recompressed or edited derivation, the most common shape of a copied listing image. Corrected wording (script header + no-URL output now carry it verbatim): no byte-identical copy is known; derivation is undetectable by this method; the residual exposure is UNMEASURED, not zero. Re-run output pasted:

```
# local image files hashed: 69
# remote URLs known to the site: 0 (amazon-hosted: 0)
# nothing to compare: no Amazon-hosted image URL is known to the site.
# PA-API image URLs are never persisted (products carry site-local paths only),
# so NO BYTE-IDENTICAL COPY IS KNOWN. Derivation is NOT detectable by this
# method: a resized, recompressed or edited copy of a listing image hashes
# differently and will never be flagged here. The residual exposure to
# derived copies is UNMEASURED, not zero (owner UNIT K item 3 correction).
exit=0
```

### K4 — RUNBOOK.md:471 vs the provenance census

The sentence, verbatim: "**Images**: the site displays its own editorial product images; the admin connection test hotlinks Amazon CDN images (never re-hosted/downloaded)."
The contradiction: 20 of 20 live products display an image whose provenance is UNRECORDED (J4/K5) — "its own editorial product images" is not supported by any record. No policy copy was rewritten. Two candidate wordings for the owner to CHOOSE (both true under the census):

- Wording A (owner-made claim): "Images: the site displays its own editorial product images — owner-photographed or owner-generated; each image's recorded source lives in the admin product editor, and images without a recorded source are flagged UNVERIFIED there."
- Wording B (mixed/unknown origin claim): "Images: product images are editorial selections; a recorded provenance (owner-photographed / owner-generated / supplier-permissioned) is kept in the admin product editor, and images whose source is not yet recorded are flagged UNVERIFIED until it is."

### K5 — which live product pages render an unrecorded-provenance image

ALL 20 live product pages. Prod API read (2026-09-26, 20 rows, primary_image verbatim): muji-aroma-diffuser, aesop-resurrection-hand-wash, le-creuset-dutch-oven, bang-olufsen-beoplay-h95, away-carry-on, muji-cotton-bed-sheets, aesop-parsley-seed-cleanser, le-creuset-stoneware-mug, bang-olufsen-beosound-a1, muji-travel-organizer-set, aesop-reverence-hand-balm, le-creuset-skillet, away-everywhere-bag, muji-led-desk-lamp, bang-olufsen-beoplay-ex, aesop-geranium-body-cleanser, muji-stainless-steel-tumbler, le-creuset-salt-pepper-mills, away-toiletry-bag, muji-ultrasonic-humidifier — every row carries a site-local image with image_source empty (the column did not exist before UNIT J item 2). The admin already surfaces this per row (IMG UNVERIFIED chip) and in the editor (red ProvenanceBanner). AWAITING OWNER WORDS: the one-line editor note stating what provenance means for an image beside a buy link — nothing written by the agent (no invented policy copy).
