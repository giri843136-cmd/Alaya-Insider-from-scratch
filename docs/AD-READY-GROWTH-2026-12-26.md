# ALAYA INSIDER — advertising and shopping funnel readiness

## Owner objective

Prepare the shopping UI for advertising without sacrificing the affiliate funnel or deploying unapproved tracking. The owner's existing choice is **left and right gutters only**, no in-content ads or overlays.

### Verified baseline (December 26)

The public HTML contained the AdSense loader even on search and privacy pages, despite zero configured manual units and no visible rail shell. The published privacy policy still said no advertising or cross-site tracking cookies. This release keeps ownership verification and authorized-seller discovery but makes actual ads an explicit, fail-closed Admin Settings choice. It does not claim approval by AdSense or ad revenue.

### Layout and activation

- 160×600 side units, fixed reservation; two rails at desktop width ≥1440px **and** height ≥760px. Below that, no rail footprint or requests. No overlays, in-content placements, hidden ad requests or automatic refresh.
- Eligible content surfaces: home, clean catalogue browse, taxonomy, brand and editorial/collection pages. No new ads on product details, search or filtered results, comparison, saved, discovery, outfit or 3D showroom flows, legal/contact or admin.
- Admin Settings provides a no-network desktop/phone layout preview, verification-only mode, two numeric unit IDs and explicit readiness confirmation. A legacy contradictory policy prevents activation. The confirmation is not a compliance certification.
- Existing publisher verification metadata and matching ads.txt remain available. No third-party ad requests are made by this feature in verification-only or preview mode.
- To activate: use the existing AdSense account, create two fixed-size display units and copy the numeric slot IDs. Confirm the domain/account are approved, disable Auto ads (especially in-page/anchor/vignette formats), configure a Google-certified CMP and current requirements for the relevant markets, and obtain owner approval of accurate privacy/cookie policy text. Save the policy and settings, then select manual desktop rails. The owner can revert to verification-only at any time.
- No real ads were clicked, no live ad serving was enabled, no policy text was silently changed, and no catalogue data was modified.

Primary guidance: [AdSense site connection and verification](https://support.google.com/adsense/answer/7584263), [placement policies](https://support.google.com/adsense/answer/1346295), [consent management requirements](https://support.google.com/adsense/answer/13554116), [Web Vitals](https://web.dev/articles/vitals).

## Measurement

Only after the existing analytics consent and gtag readiness, emit:
- `shopping_search_results`: returned product count, available-photo count, whether scoped or fuzzy, whether products were found (no raw query text).
- `select_item`: a genuine product-card or rail selection, public item ID and surface, not a fabricated product impression or retailer click.
- `view_item` and `web_vital`: retained, with privacy-filtered page path and page type; initial product/search events aren't marked seen until the analytics queue exists.
- `affiliate_outbound_click`: existing real affiliate click event unchanged. This is not a completed sale or a commission.

The Google Analytics reports and real user traffic must be checked after deployment; a code test is not a promise of report delivery, commissions or revenue. Use result-to-selection-to-product-to-affiliate click rates to identify worthwhile improvements before measuring publisher ad revenue against affiliate revenue. Never artificially click an ad or affiliate link to test accounting.

## Product-level attribution follow-up

The live public search and catalogue responses deliberately omit internal database IDs. A selection cannot depend on them. Use one bounded slug-based `funnel_item_id` (deterministic short key for long slugs) across product selection, product view, and actual outbound click. Standard ecommerce item entries share that key; the older top-level internal `item_id` on product-view/outbound events stays available for existing reports. Compare-page CTAs supply the public product slug to the analytics helper without adding it to the durable click transport payload. This keeps the existing affiliate key event and historical ID intact, and adds a joinable funnel dimension without exposing internal IDs on public cards.
