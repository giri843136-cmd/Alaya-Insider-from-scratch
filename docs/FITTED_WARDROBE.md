# Catalogue fitting and image search

## What happens on import

The atelier reads the published Fashion category tree and the visitor's market. Ordinary catalogue imports do not need a code change. Search reads the current database and recommendations also use its revision. Products need a supported role, an eligible retailer destination, a valid slug and an image field. Age-specific products, unsupported items and unstitched material do not use the adult outfit editor.

The atelier and the search index check marketplace identifiers. When the primary photograph disagrees with the slug, a permitted matching gallery view can take its place. If none is available, the outfit editor keeps a labelled selection for direct links, manual searches and saved looks. It excludes that photo from default recommendations and visual indexing. Resolve the supplier or parent-variant mapping before replacing any source data.

In production SQLite, the background worker starts on database initialization. It walks 64 products per page, pauses between pages and checks again after each sweep. Downloads are restricted to approved supplier hosts and size limits. Access denials trigger a host cooldown. An inaccessible photo may require a permitted local copy. The worker computes local descriptors without model API charges. An existing configured remote query provider keeps its separate vector space. Changed URLs are rechecked, so use a new URL when changing the bytes of an existing photo. Progress depends on the host staying active, image access and catalogue size. An already open page may need refreshing.

The worker stores vectors in discovery_cache and retry status in discovery_photo_sync. The switch DISABLE_PHOTO_SYNC=1 stops this loop. The existing manual and scheduled local-file backfills still work. PostgreSQL deployments need separate worker support.

## Three kinds of display

1. A style study uses the supplied Bordeaux silhouette on women’s looks or a neutral display form on men’s looks. Shapes, trim and colours are illustrative. The product photograph and title identify the selection. The app does not infer exact fit, texture, body measurements or cloth simulation from the listing.
2. A fitted outfit requires a matching body plus an individually aligned GLB for every selected slug.
3. An independent product GLB can appear on a published product page, even outside the supported outfit categories. This lets suppliers provide geometry for items without a compatible body.

## Providing real assets without changing code

The server checks the fitting directory beside the active database, or ATELIER_ASSET_ROOT when set. Have a trusted asset feed place its validated files there. Write to a temporary file first and rename the completed file into place. The application never guesses a download URL for an absent model. Product CSV imports alone supply no geometry.

- products/<product-slug>.glb contains an individual product.
- women/body.glb and men/body.glb are fixed-pose, neutrally clothed bodies.
- women/items/<product-slug>.glb and men/items/<product-slug>.glb contain just the wearable item, with both shoes or earrings in the same file.

The deployed public/studio/fitting tree remains available for bundled outfits. A persistent rig takes precedence over its bundled counterpart, so keep one coherent version of each body and garment set. Install the new version as a complete set and reopen the look. Back up the fitting directory separately from SQLite.

Use self-contained GLB 2.0 files up to 48 MiB each, metres, Y up, +Z forward, floor-centred origin and the same global coordinates and pose for every piece. Use uncompressed geometry and embedded JPEG or PNG images without external URIs. Preserve PBR materials, UVs, tangents, eye geometry and hair transparency. Check the front, sides, back, footwear and jewellery on the intended rig before publishing. The application will not resize or rebind a garment to a different body.

## Verification

Use **Admin → Discovery → Check fashion and 3D coverage** to count published Fashion rows, style eligibility, individual fitted files, standalone files and photos requiring review. Counts overlap. File presence does not confirm asset quality or a complete combination. The photo review count checks identifiers and addresses and cannot guarantee supplier availability.

Use a published test item with a unique title to check search, swap, undo and saved looks. Test an image replacement with a different URL and archive the item. Verify that no unpublished result returns. Check low-memory devices and physical Safari and Chrome separately. A missing asset, failed texture load or unavailable WebGL must never be advertised as an exact match.

## Supplier indexing schedule

A second worker runs from the main branch in GitHub Actions at minutes 22 and 52 UTC. It uses the same CRON_SECRET as the existing Discovery schedule. It does not need an AI key. It reads approved links for published rows, checks the supplier host again, and computes the same 63-value descriptor as the website. A supplier receives no site credentials. The website rechecks the listing and image URL before accepting each descriptor. Changed links and later imports are eligible on subsequent passes.

The job stops requesting a supplier for the run on HTTP 403 or 429. A failed URL is eligible for another attempt after six hours. Review the Catalogue photo descriptors job totals for attempts, saved vectors, failures and paused suppliers. The runner never uploads shopper photos or changes product records. Only a permitted source accessible to at least one worker can be indexed. Set DISABLE_PHOTO_SYNC=1 on the website to pause both workers. Publishing products with their original permitted photos under /images/ or through uploads avoids relying on supplier availability.
