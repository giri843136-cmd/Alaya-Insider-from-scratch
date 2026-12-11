/**
 * Beauty & Personal Care — the owner's reviewed category-image set (uploaded to main,
 * Unit AS-1 adoption 2026-11-19).
 *
 * 35 assets: 1 department banner, 7 category cards and
 * 27 subcategory thumbnails, all flat under public/images/categories.
 * The wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface BeautyReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const BEAUTY_REVIEW_ART: BeautyReviewArt[] = [
  // 2026-11-19: the owner's re-delivered banner (1920x1080 webp, 120 KB) replaces
  // the 2.96 MB PNG of the same artwork — same picture, 25x lighter.
  { id: 'ALY00102', file: 'aly00102-beauty-department-banner.webp', sha256: '7b919ce47c03cdb9cc514928c73e11f5805e25588be294317d7a706b454f1b6e' },
  { id: 'ALY00103', file: 'aly00103-skincare-category-card.webp', sha256: '33ae356453b80a2a0c476b2c10f4a55723881fbad5db4f54009b57db1b0bfdb6' },
  { id: 'ALY00104', file: 'aly00104-cleansers-makeup-removal-subcategory-thumb.webp', sha256: '6d9da9a0b97ef88b4008bdd3b69e61aa06e204a7132ec19ef49d83954965570a' },
  { id: 'ALY00105', file: 'aly00105-serums-targeted-treatments-subcategory-thumb.webp', sha256: '8573fbacfaab554c53140253bd7087446a2c2a46378043d66da4a829edf9f636' },
  { id: 'ALY00106', file: 'aly00106-moisturisers-skin-comfort-subcategory-thumb.webp', sha256: '7e1de6ec1e011175d2047e6b2f809e5e0eb8f2bfe0b7c16667feddf3d46708ba' },
  { id: 'ALY00107', file: 'aly00107-sun-care-spf-subcategory-thumb.webp', sha256: 'b2da4228503e987788641989b85634bd7cf26729b19bb2e125bc08a700759d3a' },
  { id: 'ALY00108', file: 'aly00108-masks-exfoliants-skincare-tools-subcategory-thumb.webp', sha256: 'd4878164844e2e2f75b3c6ad5373a54d18b349106b56863e9d10f3050851c148' },
  { id: 'ALY00109', file: 'aly00109-makeup-category-card.webp', sha256: '52e4046736f5ae5636b9b2c635c383685e13dbc526aaa44b8315239ba9505a8b' },
  { id: 'ALY00110', file: 'aly00110-complexion-base-makeup-subcategory-thumb.webp', sha256: 'e452af1f347c1598123a7a981887078c5305056adfcdf746defbf558441a69ca' },
  { id: 'ALY00111', file: 'aly00111-eye-brow-makeup-subcategory-thumb.webp', sha256: 'ccef0eb2242c32c57af2153b8aecd45e03c1ffa401ae9285a1d2af49aff7f4a0' },
  { id: 'ALY00112', file: 'aly00112-lip-colour-lip-care-subcategory-thumb.webp', sha256: '380c3252463ed61e5cd9be8050503eeb1384152ee75f1c68001bf5078cdb045e' },
  { id: 'ALY00113', file: 'aly00113-nail-colour-manicure-subcategory-thumb.webp', sha256: '5e86bb68432a64429a97408f06dfd8a59d38be69a9caefe809e748d48145f3c9' },
  { id: 'ALY00114', file: 'aly00114-haircare-category-card.webp', sha256: 'dd6bb5e3822da30e9aec7a8e834b2637a61fc1d39435de23d9b6d58586169c3c' },
  { id: 'ALY00115', file: 'aly00115-shampoo-conditioner-subcategory-thumb.webp', sha256: '5063e98a94081b811f0b513d5414c1c9d40194877350edd7e027af0e653c3354' },
  { id: 'ALY00116', file: 'aly00116-scalp-hair-treatments-subcategory-thumb.webp', sha256: 'e75c6a2f0c02d78df38432b0c8121e900f185740402d285a104544a61148106d' },
  { id: 'ALY00117', file: 'aly00117-styling-finishing-subcategory-thumb.webp', sha256: '87d50953b98c7027ddb0f1a027c8d3e885e87ec949e85455bdbb176c8e4b98d7' },
  { id: 'ALY00118', file: 'aly00118-hair-styling-tools-subcategory-thumb.webp', sha256: '14e1575c17c9138db59b502fbccba653e0d8227267351d52e7ace051f1822f41' },
  { id: 'ALY00119', file: 'aly00119-body-care-bath-category-card.webp', sha256: 'aa395dbe6e4b5144ee28d885ee4b7c75d4b48899eddb761a38ba46c00e8a17dc' },
  { id: 'ALY00120', file: 'aly00120-body-wash-cleansing-subcategory-thumb.webp', sha256: 'd2b20625c0c624181a474ac08847a25beedd770b38fcca928e3ee5e6441e5717' },
  { id: 'ALY00121', file: 'aly00121-body-moisturisers-hand-care-subcategory-thumb.webp', sha256: 'dc90a3ce43588bc6d33a136c6ffaa66f4dcfdd451d94ac1efa7e720a70453f1a' },
  { id: 'ALY00122', file: 'aly00122-deodorant-freshness-subcategory-thumb.webp', sha256: 'd5ead0eaaf0eb470ca9c068d429b6da17babcb8f927e57faa19af77e621ecb9c' },
  { id: 'ALY00123', file: 'aly00123-bath-rituals-home-spa-subcategory-thumb.webp', sha256: 'da0877dc8f2cb76ff130318dce9dc662f55692e3744bcd8a8e7bc5cd1c9ea16e' },
  { id: 'ALY00124', file: 'aly00124-fragrance-category-card.webp', sha256: 'a11c9fae2eaba03046f976a4608ce83cf0fdb58e86310ca346d4cf001a7a890e' },
  { id: 'ALY00125', file: 'aly00125-perfume-eau-de-parfum-subcategory-thumb.webp', sha256: '133c724f5bd3b1e8632ae9fd971d9cffdd8a7bc89c8a5c67228ddd8c794510f2' },
  { id: 'ALY00126', file: 'aly00126-cologne-body-mist-subcategory-thumb.webp', sha256: '3a0467a4c64ffff31ae84dcda4507469fdd6d843bd92dbd9e7a1a0bd039edb9e' },
  { id: 'ALY00127', file: 'aly00127-discovery-sets-travel-sizes-subcategory-thumb.webp', sha256: 'aab86c0b37bb6e79d634054a29f2cf62ae0854a59239d5b541ab7a6452cbe308' },
  { id: 'ALY00128', file: 'aly00128-beauty-tools-category-card.webp', sha256: '005b16c55f7cf36dac58a8aa0366bc279c76911e496555f46ade09c1d9d7689f' },
  { id: 'ALY00129', file: 'aly00129-makeup-brushes-applicators-subcategory-thumb.webp', sha256: 'af60f8ff2dbfc081e5e9fa5aca4ff233fcbad2b6cae7be93bfd6d0a71a8696bc' },
  { id: 'ALY00130', file: 'aly00130-facial-skincare-devices-subcategory-thumb.webp', sha256: 'ffce0dfad0ce6acc1d800c4ac94dc9ab4ccbbf7e7469fa6bb098c1d764144fa8' },
  { id: 'ALY00131', file: 'aly00131-hair-removal-grooming-devices-subcategory-thumb.webp', sha256: '5cc39cb69a609860d2ec48cedf712b5f9c999fdc921634f3f463d29002a2f657' },
  { id: 'ALY00132', file: 'aly00132-manicure-pedicure-tools-subcategory-thumb.webp', sha256: 'c4a2760914c6b7357af278495381fdab5939336ad9fb46f7c30f995586337c8b' },
  { id: 'ALY00133', file: 'aly00133-daily-grooming-oral-care-category-card.webp', sha256: 'eba27ef6b96ff956c29b89f8296eaaf5dc06c36d6dbaa8020d4ba44834569b17' },
  { id: 'ALY00134', file: 'aly00134-shaving-beard-care-subcategory-thumb.webp', sha256: 'edb5006685c9849eb44fb86cdaf26410c9250dbf2e01d0f7c5bbd08da02d6116' },
  { id: 'ALY00135', file: 'aly00135-toothbrushes-oral-care-subcategory-thumb.webp', sha256: '8d850b804cc6856ae8797734e84a64c22d2f5fc3418802e37e88975b5cdcda83' },
  { id: 'ALY00136', file: 'aly00136-dental-essentials-subcategory-thumb.webp', sha256: '4001939e8c78247b3292ad426acd4f62c7526c2a06f945fe8aa9b1da85ce5713' },
];
