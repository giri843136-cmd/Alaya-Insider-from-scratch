# Intent-led shopping and discovery update — 31 December 2026

## Changes
- Generic pants and belt requests now exclude combined garments unless the visitor explicitly asks for the combined product. Bangles have a distinct product class and the observed transposition "bangels" uses the same catalogue shelf as "bangles". All three storefront search surfaces share the rules.
- Four practical measurement guides (socks, bangles, standalone trousers, belts) are linked by the existing guide navigation and sitemap. Relevant guides appear separately from search matches. Missing stocks are not represented by unrelated products. Existing reading lamp calculator now subtracts base width from clear space, not the reverse.
- The cinematic hero uses a new, smaller editorial image; the original image and actual catalogue records are preserved. The photo-led outfit editor and product detail use product photos first; optional legacy 3D previews remain explicitly opt-in. Selection URL persists, and side-by-side alternatives can be compared without discarding the look.
- Phone and laundry planning screens provide purpose-specific accessory search links and private local compatibility notes. No catalogue or model-specific compatibility is fabricated.

## Safety and release
No product imports, changes to the production database, affiliate destinations, advertising, subscriber delivery, or backup settings. Do not treat a click as a confirmed sale. The normal CI, SAST, CodeQL, dependency review and production backup gate remain mandatory. Recheck the actual served release and public catalogue before declaring deployment successful.

## Validation
Node 22.22.3: type generation and TypeScript passed; targeted lint passed; focused search and measurement tests passed. Production is not changed until a reviewed release passes its normal gates.
