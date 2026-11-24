/**
 * Sports & Outdoors — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
 *
 * 28 assets: 1 department banner, 7 category cards and
 * 20 subcategory thumbnails, all flat under public/images/categories.
 * The wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface SportsReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const SPORTS_REVIEW_ART: SportsReviewArt[] = [
  { id: 'ALY00228', file: 'aly00228-sports-fitness-outdoors-department-banner.webp', sha256: '6ddc661a7fe1abc922f3173fc4140366bea518b3050882b568f0dcfb1b8ee2d3' },
  { id: 'ALY00229', file: 'aly00229-fitness-training-category-card.webp', sha256: '562e877d88ec86e9b93230def41fd91559e6c1bb0ef43788d57a8a0c22038a11' },
  { id: 'ALY00230', file: 'aly00230-cardio-home-training-subcategory-thumb.webp', sha256: '582b6f2ecaf0cecff3351d816f7ff268598a74ef436c090b4c9ad359e5808378' },
  { id: 'ALY00231', file: 'aly00231-strength-resistance-training-subcategory-thumb.webp', sha256: '873605bdea91df7fab4f517ca292de6e9f075b1dfe27af2869c19140ce215771' },
  { id: 'ALY00232', file: 'aly00232-fitness-accessories-tracking-subcategory-thumb.webp', sha256: '5c3f720dcb6119a834e2540a5753288e927b74fbe2ba8786323812f0c64e5239' },
  { id: 'ALY00233', file: 'aly00233-yoga-mindful-movement-category-card.webp', sha256: '56ba58d003315255c80f30492e51d7f64b6d8cc69970334da6ad5b4142850258' },
  { id: 'ALY00234', file: 'aly00234-yoga-pilates-equipment-subcategory-thumb.webp', sha256: 'a53fb90d2bcba67c9d1034607d81751bbb664dc21675f28314f5ae790ba668f8' },
  { id: 'ALY00235', file: 'aly00235-stretching-mobility-tools-subcategory-thumb.webp', sha256: '95e8ee110ded731dec4b983de6e3ac013ea4576cd6c48f5456ba5785f745df1c' },
  { id: 'ALY00236', file: 'aly00236-meditation-movement-comfort-subcategory-thumb.webp', sha256: 'a9d04f9872d6d28913fa8c87236b3d023cc822eec3d04807b7618cf5c7507fbe' },
  { id: 'ALY00237', file: 'aly00237-team-racket-sports-category-card.webp', sha256: 'dca9e8d639dad5b07693331b2f3ac87874b939e1760f3bc5960481b3886ab3a0' },
  { id: 'ALY00238', file: 'aly00238-football-soccer-basketball-subcategory-thumb.webp', sha256: '654dad6a18002e9b318bb0b2760318189cc31ed3721f457946e666f61711c8b7' },
  { id: 'ALY00239', file: 'aly00239-cricket-badminton-subcategory-thumb.webp', sha256: '0215577983e3cae1d0de85f67d603c0f39543989d1875e970ec4e6e06a9fe288' },
  { id: 'ALY00240', file: 'aly00240-tennis-pickleball-court-games-subcategory-thumb.webp', sha256: 'd545e0f76a3111a9f21cb9ea0b31d15df812cbf336617c180f89e48ebe5f4e16' },
  { id: 'ALY00241', file: 'aly00241-cycling-wheeled-recreation-category-card.webp', sha256: 'bcc94941e1e02cd47d338aeea0cdaf88c6354bed4c0c7cbd025050554dbbdcf5' },
  { id: 'ALY00242', file: 'aly00242-bicycles-cycles-subcategory-thumb.webp', sha256: '535b7931b6734806c2488fe6a3347c59aefe0cb6274006cdbf31ab8903801a91' },
  { id: 'ALY00243', file: 'aly00243-helmets-protective-gear-subcategory-thumb.webp', sha256: 'd8cb179e33061205e6b2ae85d1e1e220d55064c308207c98f2cc61b1d6310853' },
  { id: 'ALY00244', file: 'aly00244-bike-parts-ride-accessories-subcategory-thumb.webp', sha256: 'b983b89efb4141cd952fd89c0773fe0a0fb75ac5eb9cf6687d1da097424bc1f4' },
  { id: 'ALY00245', file: 'aly00245-camping-trail-category-card.webp', sha256: '650d51d1c49b7ed456cb35f9cac98ee00b0b1880ae1dc8db373eb3bc43c69bc5' },
  { id: 'ALY00246', file: 'aly00246-tents-campsite-shelter-subcategory-thumb.webp', sha256: '8822fbde89a3cf19ba61ac99d972cdf6cf0a10c5e2310ef82f4503f974a7c967' },
  { id: 'ALY00247', file: 'aly00247-sleep-systems-camp-furniture-subcategory-thumb.webp', sha256: 'c410c53332f9cde8d4c2abafe126cd23fc8bb4c3b7fb4fc935cf2d5831fb7b8f' },
  { id: 'ALY00248', file: 'aly00248-hiking-packs-trail-gear-subcategory-thumb.webp', sha256: '831df85cd16658b69a7f5e556b0671c35f2f2ffa8788bdfefbd3700882ec0628' },
  { id: 'ALY00249', file: 'aly00249-water-outdoor-recreation-category-card.webp', sha256: 'd6f507e3ec547cbc37d053fcf3ecb6403aa35ccd4fba2044bedff8e4451bbc35' },
  { id: 'ALY00250', file: 'aly00250-swimming-pool-essentials-subcategory-thumb.webp', sha256: '0165a85ace97b91593aa3652bfd49df54662943d0361a427d14f8d58f03af9e3' },
  { id: 'ALY00251', file: 'aly00251-fishing-boating-accessories-subcategory-thumb.webp', sha256: 'c4bfbf354d52edbef477729b299b3c7769705f7e8879e5c195f43e246e3427cf' },
  { id: 'ALY00252', file: 'aly00252-lawn-games-outdoor-leisure-subcategory-thumb.webp', sha256: '7547e346d8ec70e85053b5d983a16083ddc16969d3e23a850151f482314d9aed' },
  { id: 'ALY00253', file: 'aly00253-sports-lifestyle-fan-gear-category-card.webp', sha256: 'a3b330f7213df2007e9a0a8612ed2abc750b0589af77245906b15adaa5555b5f' },
  { id: 'ALY00254', file: 'aly00254-sports-bags-equipment-storage-subcategory-thumb.webp', sha256: 'b72ebaf7eee90dd2e31278a4ffeb094b943e5d44ddfb0a32cbcd630db3f3d8d1' },
  { id: 'ALY00255', file: 'aly00255-team-fan-apparel-accessories-subcategory-thumb.webp', sha256: 'ed4bd30d0883d1462f273e5ed14d6a390b51f2a08049512da06bc4c4ca2d3bf5' },
];
