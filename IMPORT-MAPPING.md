# Import mapping guide — the AE tree (2026-09-29, UNIT AG)

Every CSV row's `category` cell must name an EXISTING category. Unknown
categories are REFUSED at import (never auto-created) — the P4 owner ruling.
This guide maps product classes to the categories that exist on the site
today, including the furniture-rows rule the import guide was missing.

## THE FURNITURE-ROWS NOTE (the one the guide was missing)

Furniture ASINs/rows classify under the **Furniture main** —
`category` cell = `Furniture` (resolves as `/category/furniture`).
There is deliberately NO "Furniture & Form" subcategory: the owner retired the
proposed grid sub at AE (Ruling 1 — "The sub dies; the main stands"), so
furniture is a TOP-LEVEL main with its own URL equity and every furniture row
resolves to exactly one home: the main.

## The 14 Home & Kitchen grid subs (UNIT AE)

Each sub below exists under Home & Kitchen with the image
`/images/categories/<slug>.jpg` and provenance `owner-generated`.

| Category cell (exact) | slug | Takes these product classes |
|---|---|---|
| Little Rooms | `little-rooms` | space-saving furniture, compact storage, foldable pieces |
| The Kitchen Table | `the-kitchen-table` | dinnerware, serveware, cutlery, table linens |
| Dreamland Essentials | `dreamland-essentials` | bedding |
| Bath Rituals | `bath-rituals` | towels, bath storage |
| Décor & Styling | `decor-styling` | vases, candles, throws |
| Wall Art | `wall-art` | prints, frames, mirrors |
| Light & Ventilation | `light-ventilation` | lamps, night lights, fans |
| Festive Décor | `festive-decor` | fairy lights, torans, seasonal decor |
| Party Essentials | `party-essentials` | disposable serveware, balloons |
| Air & Climate | `air-climate` | humidifiers, dehumidifiers, purifiers, diffusers |
| Fabric Care | `fabric-care` | steamers, lint removers, hangers, drying racks |
| Floor Care | `floor-care` | mops, brooms, doormats |
| Organised Living | `organised-living` | drawer dividers, shelf risers, baskets, label makers |
| The Cleaning Cupboard | `the-cleaning-cupboard` | brushes, sprays, gloves, sponges, refills |

## How the `category` cell resolves (and the ampersand caveat)

The importer matches the cell against a category's **exact name OR its
slugified form**. Two rules follow, pinned by the AG suite:

- **Ampersand names resolve ONLY by their exact Name.** slugify turns "&"
  into "and", so `Décor & Styling` slugifies to `decor-and-styling` (never
  `decor-styling`) and `Home & Kitchen` to `home-and-kitchen`. For those rows,
  write the exact Name in the cell — e.g. `Décor & Styling`, `Festive Décor`
  (note the accents), `Air & Climate`.
- **Plain names work either way.** `Little Rooms`, `Wall Art`, `Floor Care`,
  `Organised Living`, `The Cleaning Cupboard`, `Dreamland Essentials`,
  `Bath Rituals`, `Party Essentials` and `Furniture` resolve by Name or by
  their slug (`little-rooms`, `wall-art`, …).

## Other mains (unchanged)

`Beauty`, `Luxury Beauty`, `Baby`, `Electronics`, `Home Appliances`,
`Jewelry`, `Shoes`, `Handbags`, `Watches`, `Clothing`,
`Sports, Fitness & Outdoors`, `Luggage & Bags`, `Lawn & Garden`, and
`Home & Kitchen` (ampersand rule above).

## Tie-breaks (one home per product)

- Garment fabric care tools → `Fabric Care`; surfaces → `Floor Care` or
  `The Cleaning Cupboard` (mops/doormats = Floor Care; brushes/sprays = The
  Cleaning Cupboard).
- Clothing storage → `Organised Living`, UNLESS the item is garment-care
  (steamers/lint removers) → `Fabric Care`.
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
