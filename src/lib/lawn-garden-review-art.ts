/**
 * Garden, Patio & Outdoor Living — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
 *
 * 29 assets: 1 department banner, 7 category cards and
 * 21 subcategory thumbnails, all flat under public/images/categories.
 * The 7 wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface LawnGardenReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const LAWN_GARDEN_REVIEW_ART: LawnGardenReviewArt[] = [
  { id: 'ALY00346', file: 'aly00346-lawn-garden-department-banner.webp', sha256: '43741a1ceebec5230e5ba97f82df19af869ce766864a4c4908732411f4bc7582' },
  { id: 'ALY00347', file: 'aly00347-growing-plant-care-category-card.webp', sha256: '91878b624999957814ed78d3ca5629d56bd0df4504cacc3754b5d87b4b5b7362' },
  { id: 'ALY00348', file: 'aly00348-plants-seeds-bulbs-subcategory-thumb.webp', sha256: '82c2adf7045652a1129f941cb0d9c234c154b8fce690b391b2626831b75a7f68' },
  { id: 'ALY00349', file: 'aly00349-soil-compost-plant-nutrition-subcategory-thumb.webp', sha256: 'f8a696be0cf5ccc818ceb890cf70e99bf748648084ede5511b0d38073aa9fdb3' },
  { id: 'ALY00350', file: 'aly00350-pots-planters-greenhouse-basics-subcategory-thumb.webp', sha256: '0dadc90cebca80b056fdb4c96c6859d5e155ed033e3291f63c0c8c07fc6528b6' },
  { id: 'ALY00351', file: 'aly00351-garden-tools-irrigation-category-card.webp', sha256: '8ee949e71244e81df66673695b6a647aab26d2e6f00375f474947d4e2b6d9063' },
  { id: 'ALY00352', file: 'aly00352-hand-tools-pruning-subcategory-thumb.webp', sha256: '7f08a6f9ab300b9e1b22f7419e5405b97b9e810dace0fee87ed327cd6e9902c8' },
  { id: 'ALY00353', file: 'aly00353-hoses-watering-irrigation-subcategory-thumb.webp', sha256: 'd6ba7fcbd6f11714b77171ef9f606ba7c029def4edb9d2e4696ed8063fafcecd' },
  { id: 'ALY00354', file: 'aly00354-garden-carts-tool-storage-subcategory-thumb.webp', sha256: '4c2278b400b5cce3847b4144bd8d80c383fdd3812cbd04341b06d89a71fa1be4' },
  { id: 'ALY00355', file: 'aly00355-lawn-care-outdoor-power-category-card.webp', sha256: '3202e2aabf760bf718f2cb0a964ed25799955baf35e1a930a54ef22a4b77ccf3' },
  { id: 'ALY00356', file: 'aly00356-lawn-mowers-trimmers-subcategory-thumb.webp', sha256: '087d46e2d9fb1a9a2a41c57e066e77fc5ee5507ed3284df0f27acdf134781b5d' },
  { id: 'ALY00357', file: 'aly00357-leaf-hedge-tree-care-subcategory-thumb.webp', sha256: '11b3e03f81075fa1804e5ac70f3d22d613c9f42fa9a1869ea93e7a18a0d3cfa0' },
  { id: 'ALY00358', file: 'aly00358-lawn-care-ground-cover-subcategory-thumb.webp', sha256: '05441a98fa9f9ee2f468f980f445828abd1e62ca7736b3c2f93911718c8482a6' },
  { id: 'ALY00359', file: 'aly00359-patio-furniture-shade-category-card.webp', sha256: 'd423b67a0f16cfc155b4fd61c9a5f2b56ba267784834c5e863039e5d8a911920' },
  { id: 'ALY00360', file: 'aly00360-outdoor-seating-dining-subcategory-thumb.webp', sha256: '8a383f01ba07db757bafdf4311a020d7b72b0278bf64ad63c00369ca3e0067ce' },
  { id: 'ALY00361', file: 'aly00361-umbrellas-awnings-shade-subcategory-thumb.webp', sha256: '1ffccbaa08ac6eabe500cdfd5ed9f1ec780edee026a99e06b66fbe9becc0d81c' },
  { id: 'ALY00362', file: 'aly00362-outdoor-cushions-covers-subcategory-thumb.webp', sha256: '7be361a1d9b54f85c263fc360903ef48ad745a5b5c87fd8c9c894b2430058102' },
  { id: 'ALY00363', file: 'aly00363-outdoor-cooking-hosting-category-card.webp', sha256: '0091205630718c789e0df75463a20c9d19ec3d8c3295db314b3237d9b21e14f5' },
  { id: 'ALY00364', file: 'aly00364-grills-outdoor-cookers-subcategory-thumb.webp', sha256: '3df4859b3a8f5c53354da9b237108a69e69d43a7515063bdd7508273daca991f' },
  { id: 'ALY00365', file: 'aly00365-grill-tools-serveware-subcategory-thumb.webp', sha256: '82de95f4941935dd1d2976ff63668aa20eac7cec4629326b81855161b4861340' },
  { id: 'ALY00366', file: 'aly00366-fire-pits-patio-warmth-subcategory-thumb.webp', sha256: '1f15cff05cf74441bfda9861e2c22662b9be8c6678fb09f0481ea34dcaa0f42b' },
  { id: 'ALY00367', file: 'aly00367-garden-decor-lighting-category-card.webp', sha256: 'e7f70afb74db2510bf723201390a58ddb809dcc80fe51c13f5d5f241a617d833' },
  { id: 'ALY00368', file: 'aly00368-planters-decorative-features-subcategory-thumb.webp', sha256: 'f2f978396d40b6b63704d4a390f297f134deda03768d08c6565cb42777645343' },
  { id: 'ALY00369', file: 'aly00369-solar-landscape-lighting-subcategory-thumb.webp', sha256: '14bc0355637b86b23a546cfc706efb01db081f15358bbe9a27ba6740db8d1ec8' },
  { id: 'ALY00370', file: 'aly00370-bird-pollinator-gardens-subcategory-thumb.webp', sha256: 'e2e4e1ee3c98047514fead64277c12a78e7bf13340f15e24bdacfd82e2abc571' },
  { id: 'ALY00371', file: 'aly00371-pools-water-outdoor-storage-category-card.webp', sha256: '532c69b491da160a98a7118eb0ce4ff69c308e32f83c1f94754af572dce6b2dc' },
  { id: 'ALY00372', file: 'aly00372-pools-water-play-subcategory-thumb.webp', sha256: '6e32e602ca5538dab64c6310ceed49679ebb0c389ea2aa6feb75698cb757a2eb' },
  { id: 'ALY00373', file: 'aly00373-sheds-garden-storage-subcategory-thumb.webp', sha256: '4ef889f68e4e4d81cfc5d99421a1c499deb164e80b96a8c12cf44e7e6edb6ba9' },
  { id: 'ALY00374', file: 'aly00374-outdoor-structures-screens-subcategory-thumb.webp', sha256: 'd2388306b505adade8ce119eb5a95c754a804792a0c3bcc2253e5b81e288bca5' },
];
