# Production recovery — 2026-12-26

Baseline: live revision `daf3f0fa` matched main at audit time. The public version endpoint reported 57,636 products, external SQLite, persistent media and a verified December 25 backup. No production data, images, prices or affiliate links were changed during this work.

## P0: search correctness

Live /api/search, limit 6:
- phone → headphones and phone bags
- smartphone → handbags, a watch, tights, glasses and gloves
- camera → camera-style handbags
- washing machine → curtains described as machine washable
- refrigerator → storage containers described as fridge-safe
- sofa → both sofas and sofa covers
- dog food → children's clothing and bags (fuzzy matches)
- hammer → hammered-finish homeware and sneakers
- book → jewellery and bed linen
- notebook → laptop totes and backpacks
- %_ → arbitrary recently published products due to SQL LIKE wildcard semantics

Search, filter results and autocomplete now share additional explicit product classes, compound product-class parsing and accessory exclusions. Unknown product classes must have name/brand evidence rather than a mere marketing-description or tag reference. LIKE operators in user text are escaped. Explicit accessory queries remain supported. A catalogue with no matching product should return zero rather than fake relevance; laptop, football and socks were already empty at baseline and require inventory verification before acquiring more stock from approved feeds.

Tests: search/fuzzy 26 suites, 284 tests; shopper-copy and rail-product 2 suites, 12 tests; Next route type generation and TypeScript passed on the isolated checkout (Node 24, production targets Node 22). This is not a production deployment verification.

## SEO and conversion baseline

- robots.txt and sitemap.xml returned 200, valid root sitemap index; shards contained 45,000 and 13,284 URLs respectively. Page 2 of /products had a self-canonical; /search?q=phone was noindex,follow. These existing SEO repairs were live.
- Eight deterministic sampled product URLs returned 200, had canonical URLs and H1s. Two SEO titles retained marketplace barcodes that the H1 already removed. Generated SEO titles now use the cleaned label, retaining authored editorial overrides and stable URLs.
- Several sampled metadata descriptions contained raw retailer promotional prose; editorial work is still needed for unique, buyer-focused content, verified specifications and factual comparison. Do not bulk generate fabricated reviews or claims.
- Public version counters were 17 affiliate click records, 17 regional mirror records and zero page view records. These are not sales or commissions. Verify GA4 consent-aware event collection and affiliate network reporting against real dashboard figures.
- No search ranking or indexing claims can be verified without Google Search Console. Obtain the last complete 28-day performance and page indexing baseline, audit search intent and catalogue coverage, and prioritize high-value categories and comparison guides.
- Next verification: live deployment revision and repeat P0 canaries; test product links, mobile navigation, look builder and merchant destinations in a browser. No dummy purchases or affiliate click inflation. Audit actual inventory/campaign availability for empty searches, add only verified matching products. Preserve the current catalogue and existing referral parameters.

## Reconciled with live PR #461 (06:01 UTC)

PR #461 landed before #462. Production served 547a7285, with 57,636 products and the verified Dec 25 backup. Live checks showed phone, smartphone, camera, washing machine and %_ correctly empty; jeans, headphones and air fryer still worked. The remaining confirmed failures were refrigerator -> fridge containers; sofa -> sofa covers; dog food -> clothing and bags; hammer -> hammered decor and shoes; book -> jewellery and linen; notebook -> luggage. Camera lens was empty. This reconciliation preserves all #461 changes, adds product-class guards for the remaining terms and explicit accessory paths, and requires product name or brand evidence for otherwise unclassified product results. Generated metadata title cleaning is still required and retained. 31 focused suites / 342 tests passed (including existing #461 regressions), route type generation and TypeScript passed. Full Node 22 CI/build required before production merge. No production catalogue or backup changes.

## Reconciled with PR #463 and legacy navigation repair (06:30 UTC)

PR #463 landed after the first reconciled CI passed. Preserve its photo preference within relevance tiers, explicit sort choice and corresponding fixture. The photo-order test uses a unique notebook query and cleans up its two disposable fixtures so it does not pollute the independent notebook-relevance assertions. PR #464's two exact navigation aliases (shop and wishlist) are retained unchanged. The live version before #464 showed 57,636 products with external SQLite, persistent media and the verified Dec 25 backup. Full CI against the newly reconciled tree is required before merge.

Search Console accepted the correct sitemap index on Dec 26; child discovery is not yet reported. The complete public sitemap continues to be valid. The 404 and crawled-not-indexed exports were checked separately; unavailable products and retired admin/marketing routes must not be force-indexed. 