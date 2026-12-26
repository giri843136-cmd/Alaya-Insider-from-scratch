# Live autocomplete and typing repair — 26 Dec 2026

Owner reported inaccurate text suggestions and glitches after the product search release. Public baseline revision: 3c4c979e (catalogue not modified).

## Reproduced

- `headp` returned a headphones category and six jewellery headpiece products.
- `blue je` returned eight repetitive product-title rows; several included opaque SKU suffixes and no concise "blue jeans" query.
- `camera ba`, `laptop ba`, `book t sh` gave only the raw query even though the completed class had published matching products.
- `book t` suggested a writing book, but the completed `book t shirt` intentionally finds a themed shirt.
- `soffa` suggestions were empty of matches; entering it on the result page returned one sofa, a shirt, towels and unrelated garments. `laptp` returned laptop bags.
- `phone` suggested the Phone Protection & Charging category; `socks` suggested the brand SocksXpress, without any available sock product.
- Browser verified the eight near-duplicate rows for `blue je`.

## Repair

- Derive concise class completion candidates from shared catalogue vocabulary and verify matching published rows before display; no fabricated products or inferred sales.
- Preserve exact query behaviour and allow deliberate accessory intent. An actual matching class completion gets priority over misleading partial-word product suggestions. Keep the visitor's own search available.
- Clean display labels consistently with the storefront, deduplicate identical labels and cap product-only clutter.
- Retrieve indexed completion candidates beyond the first 500 priming rows; apply department restriction before candidate limits, use exact subtree membership and shared modifier synonyms.
- A missing letter or repeated keystroke may enter the strict class guard, but arbitrary substitutions cannot (e.g. shock is not sock).
- Refresh tab snapshot after its existing server TTL, show honest loading rather than stale/empty rows, refresh immediately on scope changes, prevent refocus from undoing a selected query, close on focus leaving, and align highlighting with original label offsets.
- No production catalogue, affiliate reference, backup, or data changes.

## Verification

Local initial targeted tests: 158 passed (route/type/partial/keyboard). Final TypeScript and targeted lint passed. Expanded regression suite and full Node 22 CI are required before deployment. Recheck production autocomplete, explicit accessory queries, typo results, departments and keyboard interaction after release.

Final local expanded search/suggest/fuzzy run: 29 suites passed, 337 tests passed (8 integration cases skipped when production seed/build is absent). No failures.
