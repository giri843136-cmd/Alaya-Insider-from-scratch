/**
 * Party, Seasonal & Gifts — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
 *
 * 28 assets: 1 department banner, 7 category cards and
 * 20 subcategory thumbnails, all flat under public/images/categories.
 * The 7 wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface PartyReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const PARTY_REVIEW_ART: PartyReviewArt[] = [
  { id: 'ALY00424', file: 'aly00424-party-seasonal-gifts-department-banner.webp', sha256: '002e1098456d96c8e7f25b700aa2bd6375969ba7d73081c7224631386f1ca41f' },
  { id: 'ALY00425', file: 'aly00425-party-essentials-category-card.webp', sha256: 'f97a3d046207db05710ff6579e8d87a428189a867d5686246907c80da4732fad' },
  { id: 'ALY00426', file: 'aly00426-party-kits-table-settings-subcategory-thumb.webp', sha256: '750c95e3a8209f64ba00f42d7d18a44b739ed04df8597d3c48e030cbddbb4d9b' },
  { id: 'ALY00427', file: 'aly00427-balloons-celebration-details-subcategory-thumb.webp', sha256: '6e39141db14dcbe620c52cd94322c97dcb48d0da1f1bf446548a75b586f9db89' },
  { id: 'ALY00428', file: 'aly00428-party-favors-guest-gifts-subcategory-thumb.webp', sha256: 'dce01e4f3ca55a58d490a2a377c54c6749e18fc95f60252c31d501d8dcbf9ca2' },
  { id: 'ALY00429', file: 'aly00429-gathering-tabletop-category-card.webp', sha256: 'b7f49a972a862f898e515f8ea1de913180645d7fa20c20579e26ffff00805c68' },
  { id: 'ALY00430', file: 'aly00430-serving-hosting-accessories-subcategory-thumb.webp', sha256: 'ebe92f5715d304644c973095f2eb1b881182c475db1829de3e662826fbe8394d' },
  { id: 'ALY00431', file: 'aly00431-dinner-parties-seasonal-hosting-subcategory-thumb.webp', sha256: '3cefa9778c922ab76c966d17243b1e8d57e4de90269449b7845ae0d6965709fa' },
  { id: 'ALY00432', file: 'aly00432-outdoor-gatherings-subcategory-thumb.webp', sha256: 'ce9b8d717ec3f4f19cfa3f3d5b549bb4f171f4c263bf61507ba39171fcd41307' },
  { id: 'ALY00433', file: 'aly00433-invitations-paper-goods-category-card.webp', sha256: 'b7f30c20639e3c38b3345baad22e20a37e7f5119d51b90b0f2b6e9ba6dd7d3b0' },
  { id: 'ALY00434', file: 'aly00434-invitations-announcement-cards-subcategory-thumb.webp', sha256: '33ed3ea921fd8dc83432581a1ed66698474e6c9d13a3d68b6dd0230a993d2ca7' },
  { id: 'ALY00435', file: 'aly00435-greeting-cards-gift-notes-subcategory-thumb.webp', sha256: '92896b24f3dacc0b447d8a43951285602e70605c4a65d4d1624bb987f96d0831' },
  { id: 'ALY00436', file: 'aly00436-banners-signs-paper-decor-subcategory-thumb.webp', sha256: '66ba78d145cde1c2b9bb491c75ecb323922efc56b3b18ba7fff0d91823ca051a' },
  { id: 'ALY00437', file: 'aly00437-festive-seasonal-decor-category-card.webp', sha256: '20bc1d399e0d569eaf8e98b3ce181c4a9a2aa6bfaa7ac5b694060c5a480455a9' },
  { id: 'ALY00438', file: 'aly00438-holiday-lights-ornaments-subcategory-thumb.webp', sha256: '0861439bb868d0e5a7cf5a27957be5316df7abe8852e32e451ef2bbe908a3427' },
  { id: 'ALY00439', file: 'aly00439-seasonal-table-home-details-subcategory-thumb.webp', sha256: 'c6018c5b1e8243ea54e4ec0d228cd337b31185d9a3604528521d5f521ded37aa' },
  { id: 'ALY00440', file: 'aly00440-costumes-celebration-wear-subcategory-thumb.webp', sha256: 'e4f968b740a58d9e95ef628237678971556690d23ce15b9f8d756f5048b5664c' },
  { id: 'ALY00441', file: 'aly00441-gifts-gift-wrap-category-card.webp', sha256: 'dea2c3ffc3250aae04fc5a1112284493eb6709bbbd6e40e65217168d9b4c0899' },
  { id: 'ALY00442', file: 'aly00442-gift-boxes-bags-wrapping-subcategory-thumb.webp', sha256: 'b7bc387d244fe54dc4bde8f763a11e27e1f0de4f3d439684b2e992d84af5a7ab' },
  { id: 'ALY00443', file: 'aly00443-curated-gift-sets-keepsakes-subcategory-thumb.webp', sha256: '50e92f46c3a71b9edf292df34f47489bc45cb1ba307ac83ec88d73c457c2aac6' },
  { id: 'ALY00444', file: 'aly00444-gift-cards-digital-gifts-subcategory-thumb.webp', sha256: 'b5ea65c1ff36426a74dea309b475771f01df87253a21741c73f3b83e83b20ccb' },
  { id: 'ALY00445', file: 'aly00445-flowers-occasion-details-category-card.webp', sha256: '34bf1149e8f690ff44c6c7b38b7327302d99aa871fb780cc70e1413c24b72553' },
  { id: 'ALY00446', file: 'aly00446-bouquets-decorative-flowers-subcategory-thumb.webp', sha256: '27d909a9db52535b14f11d71ce05d8fbbec763d6ed10ef1db1ce394357e87721' },
  { id: 'ALY00447', file: 'aly00447-milestone-ceremony-decor-subcategory-thumb.webp', sha256: '5e5d7f1608d1293d3f479f34bb4cc05bdd31aef7bcb6d4de6b09fb2dded84f60' },
  { id: 'ALY00448', file: 'aly00448-wedding-bridal-details-subcategory-thumb.webp', sha256: '37887fe0c31e8fcd491e888be3a89351713666f3efd8c3a84d2c0c6974a4a403' },
  { id: 'ALY00449', file: 'aly00449-cake-celebration-baking-category-card.webp', sha256: '7ea9496e8ac8eefb1c0542d78f16dcab23a4f9258f4620c0d0da79be0fa03360' },
  { id: 'ALY00450', file: 'aly00450-cake-toppers-candles-subcategory-thumb.webp', sha256: 'e7dda8e996e12dd361c9212942b5c6ce5bde4775952c328bfe1e198eb2e756c7' },
  { id: 'ALY00451', file: 'aly00451-baking-tools-celebration-treats-subcategory-thumb.webp', sha256: '018e10878ddc72e1d0182f18758065ff3e3dc0b9e7908df5cd2bb26ed161927b' },
];
