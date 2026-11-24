/**
 * Toys & Games — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
 *
 * 25 assets: 1 department banner, 6 category cards and
 * 18 subcategory thumbnails, all flat under public/images/categories.
 * The wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface ToysReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const TOYS_REVIEW_ART: ToysReviewArt[] = [
  { id: 'ALY00203', file: 'aly00203-toys-games-department-banner.webp', sha256: 'd9b8819db047ff64a0d5d4d7e3025747fc363fe317561c1cf87431f39f7dac47' },
  { id: 'ALY00204', file: 'aly00204-building-making-play-category-card.webp', sha256: 'ae45b2bc593a894438cb49e600ef442ba792837c67ac58ad164e15d428d97486' },
  { id: 'ALY00205', file: 'aly00205-blocks-construction-sets-subcategory-thumb.webp', sha256: '8642b1bea85d51ac02c7c83e914f662605c5ee4bbcc2fd035f04250d1c5e3012' },
  { id: 'ALY00206', file: 'aly00206-model-kits-mini-builds-subcategory-thumb.webp', sha256: '1e146ec2db6fdab4db89013fad00806aa42ecdd7d5ded95ae3ff43a9bbe1498e' },
  { id: 'ALY00207', file: 'aly00207-creative-craft-kits-subcategory-thumb.webp', sha256: 'ca4a190d335df34fc4f991651fd40b2604cc174ed889c809a82d1acf93362d3c' },
  { id: 'ALY00208', file: 'aly00208-games-puzzles-category-card.webp', sha256: '14edc48691d5c05bf27e34bac551019326864446c99ec7e0f46730169216a2c8' },
  { id: 'ALY00209', file: 'aly00209-board-family-games-subcategory-thumb.webp', sha256: '655b281cd55ad240604e0a528110b17d3aae32293e8e246934d88a18b5acb3cb' },
  { id: 'ALY00210', file: 'aly00210-card-travel-games-subcategory-thumb.webp', sha256: '3ea8914d4f205411f405a62bfd357cbb1fc9f583a124faf7f11374ec7d064c51' },
  { id: 'ALY00211', file: 'aly00211-jigsaw-brain-puzzles-subcategory-thumb.webp', sha256: '7250d5414ffb97bac47213cc3dce79829ffddefd2b47296dbe51d15c2df89779' },
  { id: 'ALY00212', file: 'aly00212-imaginative-role-play-category-card.webp', sha256: '083447434b457c76466886e0e1d6bc56b20d37fc116e3301b6ba33b381656601' },
  { id: 'ALY00213', file: 'aly00213-dolls-dollhouses-subcategory-thumb.webp', sha256: 'a296dcc0f5e095caa1120d18b607567d75dc527bf4b6234fa275cbe1c14bb3c7' },
  { id: 'ALY00214', file: 'aly00214-action-figures-character-sets-subcategory-thumb.webp', sha256: '9e3c37b29da53dee2139b0c6f1ea005c60006cacd50fe2924622525c5b37e362' },
  { id: 'ALY00215', file: 'aly00215-pretend-play-dress-up-subcategory-thumb.webp', sha256: 'c466d4279a70d3778c2339a9ad2ec18a9f7568a384e4e01bf0ac8d5caaafd2d0' },
  { id: 'ALY00216', file: 'aly00216-early-learning-stem-category-card.webp', sha256: '5e09e6cb6a8d9810c4d15753c982acc43f979db3a5fdf2e0efa6c9d83002b7f8' },
  { id: 'ALY00217', file: 'aly00217-early-learning-toys-subcategory-thumb.webp', sha256: '96f202ada5ad799a8884f2e2f4fc4afc691d0eb0bf7296c6c14ca27ac60d9534' },
  { id: 'ALY00218', file: 'aly00218-science-coding-robotics-subcategory-thumb.webp', sha256: 'a87f0de4be84a9da9f19b02b1752b19de8a2c8230ea37452f74482bc451eb774' },
  { id: 'ALY00219', file: 'aly00219-music-sound-play-subcategory-thumb.webp', sha256: '8d07c2914ea463a103898e12a0bd50f4821635032a3705954217808e11cde4b8' },
  { id: 'ALY00220', file: 'aly00220-soft-toys-collectible-play-category-card.webp', sha256: '1fa3a89f78790c83d627aa41aa8927c573b72cd49e3cc1d67a56b8a5d37d0e4a' },
  { id: 'ALY00221', file: 'aly00221-plush-soft-toys-subcategory-thumb.webp', sha256: '2356bb8c614e709aecfd8d9fd3f215d2b92e1997cb1e80572b4e6592b21c653d' },
  { id: 'ALY00222', file: 'aly00222-collectible-figures-miniatures-play-subcategory-thumb.webp', sha256: '3d52c6d48e97f7699fd8fb64b4abf25518934cbce71b303b1790d531e0de02da' },
  { id: 'ALY00223', file: 'aly00223-toy-vehicles-model-trains-subcategory-thumb.webp', sha256: '36b1dc32fb644d564d77ce8c0f703833403f060dd736fb018f9c552285ef745f' },
  { id: 'ALY00224', file: 'aly00224-outdoor-play-ride-ons-category-card.webp', sha256: 'dacb989e2d3c2d53734948173db6f4d492f1f4aa39b66093955b578bad4924be' },
  { id: 'ALY00225', file: 'aly00225-ride-ons-kids-scooters-subcategory-thumb.webp', sha256: 'aa21baf8c1392a4b8af06af648099b0f9e0998ea557af2785bab787c63d4eaf2' },
  { id: 'ALY00226', file: 'aly00226-backyard-play-climbing-subcategory-thumb.webp', sha256: 'c774e64a91ca0b29c1998384b76e6439698f81aff204512e3250fbb6efc6e9ac' },
  { id: 'ALY00227', file: 'aly00227-water-sand-garden-play-subcategory-thumb.webp', sha256: 'ad563dd88a208c3ca1069021d655e2e9dd22b785362eff8556d41ca3b1c404d7' },
];
