# Ajio / vCommission campaign 10364 — the first conversion

Files here are the output of one reviewed run, kept so the curation is
reproducible and reviewable rather than sitting in a scratch directory.

| File | What it is |
| --- | --- |
| `source-feed-ajio.csv` | The supplier's product feed, unmodified (92 rows, 26 columns) |
| `alaya-import-89.csv` | The converted import file — 89 rows, ready for Admin → Import |
| `images-to-review.csv` | The 89 supplier image URLs, held back pending permission |

Regenerate with:

```bash
npm run import:admitad -- data/imports/ajio-10364/source-feed-ajio.csv \
  --map scripts/vcommission-maps/ajio-10364.json \
  --network vCommission --store-label Ajio --cta-label "Shop on Ajio" \
  --tracking-id 134252 \
  --out data/imports/ajio-10364/alaya-import-89.csv \
  --images data/imports/ajio-10364/images-to-review.csv
```

## What this run did

- 92 rows read, **89 written**, 3 skipped as duplicate listings (same title,
  colour and sizes as an earlier row — the importer would refuse them).
- **0 rows with an unpayoutable link.** Every row carries
  `track.vcommission.com/click?campaign_id=10364&pub_id=134252&…`, which pays
  the existing-user rate (4.2%; 8.4% for a new user; jewellery 0%).
- Rows are placed across **22 plan nodes**, not one fallback category. The
  report in the run output names the rule behind each placement.

## Two things must happen before these go live

1. **Images.** Every row's photograph is an `assets.ajio.com` URL. That is the
   supplier's Program Content: download and upload it only with Ajio's
   permission as granted through vCommission. Without that permission, leave
   `primary_image` empty and use your own photograph, or hold the row as a
   draft. The URLs are in `images-to-review.csv` so the decision is one file,
   not 89 rows.
2. **A written-up description per product.** The importer's `full_description`
   is the supplier's marketing copy. It imports, but it is not a review. Rows
   land as `draft` and stay there until each one is written up.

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
