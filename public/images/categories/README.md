# Category art

One folder per department. A department's own pictures live in its folder, so
the path itself identifies the department.

## Current state

**This tree holds no images right now.** The owner deleted the previous set
(998 files) on 2026-11-23; the folders and these notes stay so new art has
somewhere to land. Until pictures are uploaded again, a category with no image
falls back to whatever the database still points at — and a path that no longer
resolves renders as a broken image, so re-upload before the next deploy.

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
