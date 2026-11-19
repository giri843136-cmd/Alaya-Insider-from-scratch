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
  { id: 'ALY00424', file: 'aly00424-party-seasonal-gifts-department-banner.webp', sha256: 'ed92dc3fc096c8e52caaa04a722792d65198bded59b7466a256f38909768998a' },
  { id: 'ALY00425', file: 'aly00425-party-essentials-category-card.webp', sha256: '864e803ecefeb3121513ffe0dcf238d0bc862a97a96ffffce8c14cc549cf07c4' },
  { id: 'ALY00426', file: 'aly00426-party-kits-table-settings-subcategory-thumb.webp', sha256: 'f00f212ee290a77754edffb64882208b213ccd9f76d466fd7c0bef0bf6716a59' },
  { id: 'ALY00427', file: 'aly00427-balloons-celebration-details-subcategory-thumb.webp', sha256: '0ea1a34431a505638ef1f626f253d230e6d82e4a7d0493640f0c056e16e181fc' },
  { id: 'ALY00428', file: 'aly00428-party-favors-guest-gifts-subcategory-thumb.webp', sha256: '045a96d14d330db129e282c4db03ec48ab36113ce71f0901deeb4a9edf46de09' },
  { id: 'ALY00429', file: 'aly00429-gathering-tabletop-category-card.webp', sha256: 'bd0250f9cb28baad740c261714a7576cfcccc4891f5b1d38e7b3abf8bcbf681a' },
  { id: 'ALY00430', file: 'aly00430-serving-hosting-accessories-subcategory-thumb.webp', sha256: '40bc5986d67ffe0659cf1b7d853596d813e64e56e4b149c8411c4b4acebf6800' },
  { id: 'ALY00431', file: 'aly00431-dinner-parties-seasonal-hosting-subcategory-thumb.webp', sha256: 'e2116e009668b7816055b84acf5ed032b27640744b3d7d1e382a5ddace5588fb' },
  { id: 'ALY00432', file: 'aly00432-outdoor-gatherings-subcategory-thumb.webp', sha256: '94af7465c682c40f042f43af439e8476b8775e9431cca2817e9f1910d9857497' },
  { id: 'ALY00433', file: 'aly00433-invitations-paper-goods-category-card.webp', sha256: 'dd15e51fc56d9eab75ec6eeaf32d7f473d0afd7b9516f7dce0e8f726c140c586' },
  { id: 'ALY00434', file: 'aly00434-invitations-announcement-cards-subcategory-thumb.webp', sha256: '7eab1853539b1b0e82f053f3c2249763dc0669ea8deda705b4fe03faab42dab0' },
  { id: 'ALY00435', file: 'aly00435-greeting-cards-gift-notes-subcategory-thumb.webp', sha256: 'b43c359beb359f2dd88335693a2d8a7597247f48cdae32982641480ac0963eb1' },
  { id: 'ALY00436', file: 'aly00436-banners-signs-paper-decor-subcategory-thumb.webp', sha256: '44c8da350756acaf1b4878725d98c78a05f8d2689958a9993cf65108b821e6db' },
  { id: 'ALY00437', file: 'aly00437-festive-seasonal-decor-category-card.webp', sha256: 'bda86bb7001899604ac5535b941f981086caf24539b8e2c05eea46e9542b0c97' },
  { id: 'ALY00438', file: 'aly00438-holiday-lights-ornaments-subcategory-thumb.webp', sha256: '93c69b658c2efa2af98842f1e37d5e81c6aab571a92742f973cfd1f95234734d' },
  { id: 'ALY00439', file: 'aly00439-seasonal-table-home-details-subcategory-thumb.webp', sha256: '6e8b065cbe20bf7f38a557c1191573d3dc7190b021d40e14cd58e908d2882ce3' },
  { id: 'ALY00440', file: 'aly00440-costumes-celebration-wear-subcategory-thumb.webp', sha256: 'bf7daae8dbc53a23c8a2d5aa2e39bc98098e6221e69ccfe804d0314b0aea662a' },
  { id: 'ALY00441', file: 'aly00441-gifts-gift-wrap-category-card.webp', sha256: 'e82ac3c046bf8c05d3b2eac2ab3e80025d87bc4daaa900689e59e3ff749795b5' },
  { id: 'ALY00442', file: 'aly00442-gift-boxes-bags-wrapping-subcategory-thumb.webp', sha256: '447e9212aae2f0253bfab48441d3c1cd1e5913bac773e45561f633a9b94dd163' },
  { id: 'ALY00443', file: 'aly00443-curated-gift-sets-keepsakes-subcategory-thumb.webp', sha256: '88ed9f52a4ea262e648a1c518e40b22326365c658543fc45d9b57078217c4780' },
  { id: 'ALY00444', file: 'aly00444-gift-cards-digital-gifts-subcategory-thumb.webp', sha256: '55fe6b4ab0608f31d70e2389d5c0f5aa823cf1f9ada255070db3bff90320c292' },
  { id: 'ALY00445', file: 'aly00445-flowers-occasion-details-category-card.webp', sha256: '505802287b5cb604f2215efc5a1adc8c4c6cc7ab3e8ab1682b159ef0cddb8d57' },
  { id: 'ALY00446', file: 'aly00446-bouquets-decorative-flowers-subcategory-thumb.webp', sha256: '803c2d4f0ef1d37df52822a64e4c411bec5f1388a5fb12adb694055850065022' },
  { id: 'ALY00447', file: 'aly00447-milestone-ceremony-decor-subcategory-thumb.webp', sha256: '4c256592892de4bd47709fe8bf8fc41b5376a21659ccbb3421f7bc2a1d528324' },
  { id: 'ALY00448', file: 'aly00448-wedding-bridal-details-subcategory-thumb.webp', sha256: '79dea7dd1171c98e29fc7188dde68ab69ca4b4bbc6959d91eb7fff6b98705802' },
  { id: 'ALY00449', file: 'aly00449-cake-celebration-baking-category-card.webp', sha256: '4784092958bebca79a048bd8f8833945f6e6651e15aca87e475eacf95907a040' },
  { id: 'ALY00450', file: 'aly00450-cake-toppers-candles-subcategory-thumb.webp', sha256: 'dcbe4c0ac8bca0aed433d5e571bf54d8f8cd21c0eac86a55934b8e835431f353' },
  { id: 'ALY00451', file: 'aly00451-baking-tools-celebration-treats-subcategory-thumb.webp', sha256: '5559ef71f8b723b0886a62c0112616df3141f6c42dad8fe467ccc47f0367bb1e' },
];
