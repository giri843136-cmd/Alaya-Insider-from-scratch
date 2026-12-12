# Category art

One folder per department. A department's own pictures live in its folder, so
the path itself identifies the department.

## Current state

**883 pictures are in place** (2026-11-23): 450 banners, 102 category cards and
331 subcategory thumbnails, all named `aly#####-<slug>-<slot>.webp` and filed
under their department folder. The boot pass (`src/lib/category-taxonomy.ts`,
pass 8) wires them by suffix — banner files to `banner_image`, card and thumb
files to `image` — and never across. See the root README for the full table.

Three clean-up items were applied by hand on 2026-11-23:

- `electronics/aly00011-audio-listening-studio-banner.webp` was deleted — a
  duplicate of `aly00011-audio-listening-banner.webp`, which is the one wired.
- `toys-games/aly00222-collectible-figures-miniatures-*` was renamed to
  `…-miniatures-play-*`. ALY00222's live slug carries the `-play` suffix
  (owner-ruled override), so the old names could not match any row.

Five slots had no picture of their own. They were cut from the **same node's**
other picture with ImageMagick, at the size the owner's own files use, so the
framing is the one the browser already applies with `object-cover` — no new
art was drawn:

| File | Cut from | Size |
|---|---|---|
| `fashion/aly00061-women-s-wardrobe-category-card.webp` | its 3:1 banner | 1200x900 |
| `fashion/aly00062-dresses-one-pieces-subcategory-thumb.webp` | its 3:1 banner | 800x800 |
| `party-seasonal-gifts/aly00436-banners-signs-paper-decor-subcategory-thumb.webp` | its 3:1 banner | 800x800 |
| `fashion/aly00097-accessories-eyewear-banner.webp` | its 4:3 card | 1600x533 |
| `fashion/aly00089-crossbody-bags-backpacks-banner.webp` | its 800x800 thumb | 1600x533 |

Each is a placeholder of the owner's own art: drop a file with the same name
and the boot pass takes it over (it replaces earlier package files for the same
node).

## Departments

| Folder | Department |
|---|---|
| `electronics/` | Electronics & Computing |
| `home-appliances/` | Appliances & Climate |
| `fashion/` | Fashion & Apparel |
| `beauty/` | Beauty & Personal Care |
| `health-wellness/` | Health & Wellness |
| `home-kitchen/` | Home, Furniture & Kitchen |
| `toys-games/` | Toys & Games |
| `sports-fitness-outdoors/` | Sports & Outdoors |
| `automotive-mobility/` | Automotive & Mobility |
| `arts-crafts-sewing/` | Arts, Crafts & Sewing |
| `tools-home-improvement-industrial/` | Tools, Home Improvement & Industrial |
| `lawn-garden/` | Garden, Patio & Outdoor Living |
| `travel/` | Luggage & Travel |
| `collectibles-art-handmade/` | Collectibles, Art & Handmade |
| `party-seasonal-gifts/` | Party, Seasonal & Gifts |

`__parked-legacy__` is deliberately absent: it is the internal storage root for
retired legacy rows, never routed and never rendered, so it has no art.

## The three slots

| Slot | Ratio | Export size | Database field |
|---|---|---|---|
| Banner | 3:1 | 2400 × 800 | `categories.banner_image` |
| Banner, phone | 16:9 | 1600 × 900 | `categories.banner_image_mobile` |
| Tile | 4:3 | 1200 × 900 | `categories.image` |

A department paints its banner above the page; every level paints a tile in
cards, navigation and grids. A page with no banner falls back to its tile, so an
unfilled slot never leaves a hole.

## Two kinds of picture, two homes

- **Committed artwork** (this tree) — referenced by the path stored in the
  database, e.g. `/images/categories/beauty/aly00102-beauty-department-banner.webp`.
  Moving or renaming a file here means updating that path in the same change.
- **Uploads from the panel** — Art Studio sends them to `/api/uploads/<id>` and
  records them in the media table. They are owner-managed runtime media, not
  repository artwork, and `/admin/media` reports which ones are actually used.

## Format

WebP, sRGB, quality ~90. Department banner under ~400 KB, tile under ~200 KB.
