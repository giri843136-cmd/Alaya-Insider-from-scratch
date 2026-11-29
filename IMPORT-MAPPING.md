# Import mapping guide — the AS-1 master plan (updated 2026-11-29)

## What you can upload

A **.csv** file, or an **Excel workbook (.xlsx)** — the importer reads the
workbook's **first sheet** directly, no conversion needed. Cell values are read
exactly as Excel shows them: a formula contributes its last computed value, an
error cell (`#N/A`, `#REF!`) contributes nothing, and a blank cell stays blank
(never a default). The first row of the sheet is the header row, exactly as it
would be in the CSV. Legacy `.xls` (Excel 97-2003) is not readable — Save As
`.xlsx` or `.csv`.


Every CSV row's `category` cell must name an EXISTING category. Unknown
categories are REFUSED at import (never auto-created) — the P4 owner ruling.
The live tree is the owner's 451-node master plan (`seeds/alaya-taxonomy-v1.csv`,
loaded by `applyCategoryTaxonomy`): 15 departments, their children, and the
parked legacy rows that are never routed.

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

## Refusals you will see (never silent)

- Unknown category: `Unknown category "<cell>" — create it in the admin first
  (importers never auto-create categories)` — fix the cell to an exact Name
  from this guide; do NOT create a new category to absorb it.
- Sample rows (`Sample Product` / `Sample Category`) are refused outright.
- `image_source` junk (anything not one of `owner-photographed`,
  `owner-generated`, `supplier-permissioned`) normalizes to empty =
  UNVERIFIED — the row still imports, flagged for review.
