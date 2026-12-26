# Catalogue trust and recommendation repair — 26 December 2026

Baseline public production revision 2efb37c49e578edee8e2e2955e670274503d761e (PR #467): 57,636 catalogue rows, 56,954 published, external SQLite, persistent media, verified Dec 26 backup. No stored product, image, price, user, or affiliate-link data was modified.

## Reproduced live
- Nike shoes search: 24 results, 17 had no accepted photo; red dress: 24 results, 7 had no accepted photo. The corresponding detail API still emitted conflicting supplier IDs. Example: Nike Vomero listing MP000000031744091 returned image MP000000031744075.
- Customer comparison endpoint returned the wrong photo for **both** of two deliberately selected listings with known conflicts.
- Recently-viewed related endpoint returned **six** conflicting photo IDs out of eight results for the women's running-shoe anchor; the same broad footwear category also returned sandals and men's running shoes.
- Direct product HTML for four flagged listings contained affiliate destination identifiers matching their individual listing IDs. No affiliate links were followed, no purchases or click conversions simulated.
- Supplier feed provenance documentation records that many source photographs were sibling variants. Do not synthesize image URLs, borrow a similar-looking product photo, or bypass image-host access controls.

## Repair
- Exact, permitted supplier filenames in live primary and gallery fields can be reused for a matching marketplace ID; local primary assets, withdrawn/draft rows and product IDs are preserved. A missing or conflicting primary may be replaced by an existing matching gallery, never by a generated supplier address.
- Public product detail, related API, comparisons, collections, brand/category cards, journal references, style gallery, room picks and complements now use consistent photo projection. Protected editor reads retain the underlying source for correction rather than mistaking presentation repair for a source edit.
- Recently viewed and product detail recommendations use product class and explicit footwear use, reject incompatible explicitly stated audience, rank matching photos and avoid repeated display labels. No fabricated compatibility, availability, price or product data.
- Legacy non-JSON gallery cells no longer cause public product detail API parsing failure. Public responses continue to expose only their explicit allow-listed fields.
- Source identities without an approved exact photo still require a supplier-provided replacement. Display safety is not a claim that the photo was acquired or that the CDN delivered it.

## Validation
147 focused tests across nine suites passed (including import security, product API, comparison, recent recommendations, room/outfit and search); TypeScript passed. Full build and regression gates must pass before merge. Verify live revision, product count/fingerprint and preservation after deploying, then compare the original API canaries against their exact marketplace IDs. For each missing photo, report missing honestly rather than declaring it repaired.
