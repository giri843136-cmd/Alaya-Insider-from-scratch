# Ajio / vCommission campaign 10364 — the first conversion

Files here are the output of one reviewed run, kept so the curation is
reproducible and reviewable rather than sitting in a scratch directory.

| File | What it is |
| --- | --- |
| `source-feed-ajio.csv` | The supplier's product feed, unmodified (92 rows, 26 columns) |
| `alaya-import-89-with-images.csv` | **Upload this one.** 89 rows, each carrying its Ajio photo as a SOURCE plus `image_source=supplier-permissioned` |
| `alaya-import-89.csv` | The same rows with no image cells, if you would rather supply your own photographs |
| `images-to-review.csv` | The 89 supplier image URLs, for the record |

## Images: permission granted

Ajio's permission came through the vCommission publisher account (campaign
10364 / `pub_id` 134252) and the owner confirmed it on 2026-12-10. So
`assets.ajio.com` is now an entry in `SUPPLIER_PERMISSIONS`
(`src/lib/image-intake.ts`) with the grant written next to it.

The rule that has not changed: **the stored product points at a file on this
site.** At import, `image-intake.ts` fetches each photo once, checks the magic
bytes are a real JPEG/PNG/WebP (a 200 with an HTML body is refused, not stored),
writes it to the media library as `supplier-<hash>.<ext>`, and rewrites the cell
to `/api/uploads/…`. Provenance stays on the row as `supplier-permissioned`.

Regenerate both files with:

```bash
npm run import:admitad -- data/imports/ajio-10364/source-feed-ajio.csv \
  --map scripts/vcommission-maps/ajio-10364.json \
  --network vCommission --store-label Ajio --cta-label "Shop on Ajio" \
  --tracking-id 134252 --supplier-images \
  --out data/imports/ajio-10364/alaya-import-89-with-images.csv \
  --images data/imports/ajio-10364/images-to-review.csv
```

`ajio-import-images.guard.test.ts` runs the real intake over this real file with
the network stubbed: 89 fetched, 89 stored, 89 cells rewritten, and a second run
downloads nothing.

## What this run did

- 92 rows read, **89 written**, 3 skipped as duplicate listings (same title,
  colour and sizes as an earlier row — the importer would refuse them).
- **0 rows with an unpayoutable link.** Every row carries
  `track.vcommission.com/click?campaign_id=10364&pub_id=134252&…`, which pays
  the existing-user rate (4.2%; 8.4% for a new user; jewellery 0%).
- Rows are placed across **22 plan nodes**, not one fallback category. The
  report in the run output names the rule behind each placement.

## One thing still stands between these and live

**A written-up description per product.** The importer's `full_description` is
the supplier's marketing copy. It imports, but it is not a review. All 89 rows
import as `draft` and stay there until each one is written up.

## The category map is a judgement, and it is written down

`scripts/vcommission-maps/ajio-10364.json` maps Ajio's tree to existing nodes in
`seeds/alaya-taxonomy-v1.csv`. Where a supplier bucket held different kinds of
product, it carries ordered title rules with a one-line `why`. Examples:

| Supplier bucket | Row | Filed under | Why |
| --- | --- | --- | --- |
| Women > Personal Care > Face Care | Dr.sheth's Haldi Sunscreen | Skincare > Sun Care & SPF | an SPF has its own node |
| Women > Personal Care > Face Care | Mancode Day Cream SPF 15+ | Skincare > Moisturisers | a day cream is not a sunscreen |
| Women > Personal Care > Face Care | Tnw Kumkumadi Toner | Skincare > Serums & Targeted Treatments | a toner is leave-on; the site has no toner node |
| Women > Makeup > Makeup Sets & Kits | Profusion 9-Shade Eyeshadow Palette | Makeup > Eye & Brow | an eye product in a kit |
| Women > Hair Care > Hair Care Accessories | MAJESTIQUE Hand Comb | Haircare > Hair Styling Tools | a tool |
| Men > Fragrances > Fragrance Sets | WILD STONE Body Spray Travel Pack | Body Care > Deodorant & Freshness | a deo pack, not a fragrance set |

Two placements are worth a second look by the owner, because the site has no
exact node:

- **Kurta suit sets → Co-ords & Matching Sets.** Ajio sells these as a matched
  two-piece. A kurta on its own is filed under Tops, Shirts & Blouses.
- **Women's jumpsuit → Dresses & One-Pieces.** There is no jumpsuit node.

If either deserves its own branch, add it to the taxonomy first — a category is
never created by an importer.
