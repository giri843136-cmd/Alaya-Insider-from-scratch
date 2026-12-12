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
  { id: 'ALY00346', file: 'aly00346-lawn-garden-department-banner.webp', sha256: '33347ebae656cf12c3851dbbd0e387194408e72c5e06602f32bc6476dcafef07' },
  { id: 'ALY00347', file: 'aly00347-growing-plant-care-category-card.webp', sha256: 'a2866884fb249b9f20d44d257a95fa5e5289de3ed3322f964f15307b4aff4489' },
  { id: 'ALY00348', file: 'aly00348-plants-seeds-bulbs-subcategory-thumb.webp', sha256: 'be49c55c91af913512ad84b546316fa3b2c667e9db10e94b4ccae98479ab1187' },
  { id: 'ALY00349', file: 'aly00349-soil-compost-plant-nutrition-subcategory-thumb.webp', sha256: 'bc74c48da341071d91c494e02e7f32179b9af80b96c21cc0ac847b4002ef7920' },
  { id: 'ALY00350', file: 'aly00350-pots-planters-greenhouse-basics-subcategory-thumb.webp', sha256: '3c15f568d1847c90e5e371eed8f2d364b84fffc8a02d89ca2760c070c92a0a4b' },
  { id: 'ALY00351', file: 'aly00351-garden-tools-irrigation-category-card.webp', sha256: '52c5ced73c59d2763182812a56748135afa712aab00b3dec9cd2929dd9e0ff3a' },
  { id: 'ALY00352', file: 'aly00352-hand-tools-pruning-subcategory-thumb.webp', sha256: '83b52a91820ac99f299a470e49aeeaf14d1ebb01ac1830f3ace052069c5c1c89' },
  { id: 'ALY00353', file: 'aly00353-hoses-watering-irrigation-subcategory-thumb.webp', sha256: 'cb1464609602a447118559614959ab3b213e6008d56c7a0584ce9491ebe17d60' },
  { id: 'ALY00354', file: 'aly00354-garden-carts-tool-storage-subcategory-thumb.webp', sha256: 'ec0dafa037d0e37528c63566af5e37d5208b77b2ae2a5c9497a40f9d1812e91c' },
  { id: 'ALY00355', file: 'aly00355-lawn-care-outdoor-power-category-card.webp', sha256: '291940276f725abbc51f4b033243ca81e1e05722cc1a65db2a530d162d39e58b' },
  { id: 'ALY00356', file: 'aly00356-lawn-mowers-trimmers-subcategory-thumb.webp', sha256: 'be0c176be74cdee1f4ae2b86516dd4c649c777bc3671a000c91efdf89f02ab82' },
  { id: 'ALY00357', file: 'aly00357-leaf-hedge-tree-care-subcategory-thumb.webp', sha256: '690cd76ad9cda132d656f72fbb12145d4878934fa86c26a718ce11a4095b3314' },
  { id: 'ALY00358', file: 'aly00358-lawn-care-ground-cover-subcategory-thumb.webp', sha256: 'bab2c92eb398b3982de4a4dee021d2feff633df4be28adf8ae9724681b17085d' },
  { id: 'ALY00359', file: 'aly00359-patio-furniture-shade-category-card.webp', sha256: 'dd5501c295fcdf5f05047ac01e9c02f8c8a8a38aea3929f5e5a5456bc66b16be' },
  { id: 'ALY00360', file: 'aly00360-outdoor-seating-dining-subcategory-thumb.webp', sha256: '69d54294f5e76fba561259dfcf2b4a14e40cd9083c9d59bd951a6da3d7f0232e' },
  { id: 'ALY00361', file: 'aly00361-umbrellas-awnings-shade-subcategory-thumb.webp', sha256: '34f954b41d97e7f559b2ffabe89812a4bd9d5e080c8abe88374459fb409b47b3' },
  { id: 'ALY00362', file: 'aly00362-outdoor-cushions-covers-subcategory-thumb.webp', sha256: '1999b96ead00fc8157355d9187423339279c88915ffb9598722c2f20a6962f0f' },
  { id: 'ALY00363', file: 'aly00363-outdoor-cooking-hosting-category-card.webp', sha256: '1ff1e8137f8cbcb12a2fb071d1301ef66b42ea3b0ff6ef82689e4de127e95d76' },
  { id: 'ALY00364', file: 'aly00364-grills-outdoor-cookers-subcategory-thumb.webp', sha256: 'b9da93ebdddd121846e0b3082f73aef936519d032cec69effb024ec00b07cd85' },
  { id: 'ALY00365', file: 'aly00365-grill-tools-serveware-subcategory-thumb.webp', sha256: '181b544a93604498052184f9a4f5e222111087c8fbf4151fce5792b9b8f83fe3' },
  { id: 'ALY00366', file: 'aly00366-fire-pits-patio-warmth-subcategory-thumb.webp', sha256: 'd9f19385cf65205e64745cd9312f205047963e94d693522612a068001d4fe2b0' },
  { id: 'ALY00367', file: 'aly00367-garden-decor-lighting-category-card.webp', sha256: 'f09db2877927e5ff9d1ebfd57c98e777a8e5864d900282f14cc2e3c6f7b1610b' },
  { id: 'ALY00368', file: 'aly00368-planters-decorative-features-subcategory-thumb.webp', sha256: '0c2f229f6b7de65662942f686573e14fc2d5dcf8a70a5cf8a194fc10d69e1c13' },
  { id: 'ALY00369', file: 'aly00369-solar-landscape-lighting-subcategory-thumb.webp', sha256: '735298ceed642c449c3c65165568e143060aa016fb884d024ce7ddda0c8ca4aa' },
  { id: 'ALY00370', file: 'aly00370-bird-pollinator-gardens-subcategory-thumb.webp', sha256: '9bb7748d9d56f53618755bb4e68c2cb41949fd8c051d2b46f759f0fdd89bd3a4' },
  { id: 'ALY00371', file: 'aly00371-pools-water-outdoor-storage-category-card.webp', sha256: 'eb0af1ae2d8166a208a9347c04db6d163f450c741d7bdbc5e5b0c9eb3769681a' },
  { id: 'ALY00372', file: 'aly00372-pools-water-play-subcategory-thumb.webp', sha256: '99b2a8e7b7459c576e7570a8fd268ba2e6d3cd8c84e106e5f66e9a13bac61c43' },
  { id: 'ALY00373', file: 'aly00373-sheds-garden-storage-subcategory-thumb.webp', sha256: 'd7efe7a69decd5ee0187a518fd76fe10f9bec897fffe7b044142c43ae87cbbdc' },
  { id: 'ALY00374', file: 'aly00374-outdoor-structures-screens-subcategory-thumb.webp', sha256: 'cd0383e5efcdcf2161ccc28dd9b4325075a7886cf4774967f786d1b4308309e0' },
];
