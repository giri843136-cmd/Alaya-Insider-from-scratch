# Trackier publisher campaign connection

This integration provides a **read-only campaign connection check** in Admin → Import. The Trackier publisher campaign endpoint lists affiliate campaigns/offers; it is not a product catalogue. This check does not create, update, or publish any products, coupons, deals, or affiliate links.

The account key must be configured **only on the application server**, as the `TRACKIER_API_KEY` environment secret. It must never be placed in source control, a browser bundle, an import file, a URL shared with others, or logs. If a key has been exposed, revoke or rotate it in the provider dashboard and configure the replacement securely through the hosting secret manager; do not paste the replacement into chat.

The server sends the key in the `X-Api-Key` header to the fixed Trackier HTTPS endpoint. The admin route requires product permissions, disables caching, rejects redirects, uses a timeout and bounded response size, and returns only limited campaign identifiers, titles, and statuses. It does not follow a URL returned by Trackier. A successful connection confirms only that the API responded in a recognized format, not that AJIO is approved, that a particular link attributes correctly, or that products are available. The endpoint may paginate; the check is a single bounded response, not a complete export.

Allowed IPs are optional if the provider allows the field to be left empty. If IP restrictions are enabled, the provider must allow the **production server's actual outbound IP**. Do not assume a developer workstation or preview environment uses the same address.

A real product import additionally needs an approved AJIO product feed or product API with product-level identity, details, category mapping, images with confirmed usage rights, and verified affiliate deeplinks. Preview it through the existing product import flow, check duplicates and validation failures, and apply only supported rows. Never interpret campaigns themselves as individual products or fabricate a tracking-link template.
