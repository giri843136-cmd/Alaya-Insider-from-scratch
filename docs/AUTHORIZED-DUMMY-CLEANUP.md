# Authorized dummy-product cleanup

The one-time cleanup is bound to an explicit 20-slug allow-list taken from the
owner-approved production baseline. It preserves
`kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a`.

It runs automatically after database initialization only when the Supabase
backup integration is configured. Before deleting anything, the process creates
a fresh off-site backup, downloads it, restores it in isolation, and requires
both the product-count and table-count comparisons to pass against the new
manifest.

The operation refuses to proceed unless the live product inventory is exactly
the approved 21-row set (20 named dummy slugs plus the genuine Kenhao listing),
all 21 are published and active, and category/brand/collection counts remain
452/6/3. It also refuses any pre-existing slug tombstones or published-article
references. The existing explicit-ID purge core performs the delete as one
transaction, writes permanent tombstones, and removes exclusive media and
relationship rows.

Afterward it verifies that only Kenhao remains active, exactly 20 tombstones
exist for the approved products, and category/brand/collection counts are
unchanged. The ID-to-slug report is persisted under `site_settings` and exposed
through the `authorizedDummyCleanup` summary in `/api/version`.

No action occurs if the fresh backup is unavailable or fails restore
verification. A blocked attempt records its reason and can retry after a
subsequent application restart. A completed report is idempotent and never
runs again.
