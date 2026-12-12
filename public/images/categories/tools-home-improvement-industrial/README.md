# Tools, Home Improvement & Industrial

Department folder for `tools-home-improvement-industrial`.

Every picture a department paints lives here, so the file name alone says which
part of the site it belongs to.

## Slots this department uses

| Slot | Ratio | Export size | Field in the database |
|---|---|---|---|
| Banner (wide art above the page) | 3:1 | 2400 × 800 | `categories.banner_image` |
| Banner, phone | 16:9 | 1600 × 900 | `categories.banner_image_mobile` |
| Tile (cards, nav, grids) | 4:3 | 1200 × 900 | `categories.image` |

## Naming

```
aly#####-tools-home-improvement-industrial-department-banner.webp      the 3:1 banner
aly#####-tools-home-improvement-industrial-department-banner-phone.webp the 16:9 phone banner
aly#####-tools-home-improvement-industrial-tile.webp                    the 4:3 tile
```

`aly#####` is the taxonomy node id the art belongs to, so a file can be traced
back to its row without opening the database.

## How these files are used

Files committed here are served straight from the path the database stores
(`/images/categories/tools-home-improvement-industrial/…`). Renaming or moving a file here without updating
that path in the database turns the picture into a 404 — edit the row in
**Art Studio** instead, or move the file and the path together.

Art Studio's own uploads do **not** land here: they go to `/api/uploads/<id>`
and are recorded in the media table, because they are owner-managed runtime
media rather than artwork committed with the repository.

## Format

WebP, sRGB, quality ~90. Keep a department banner under ~400 KB so the page's
hero stays fast; the tile under ~200 KB.
