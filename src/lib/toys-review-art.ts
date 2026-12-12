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
  { id: 'ALY00203', file: 'aly00203-toys-games-department-banner.webp', sha256: '7271df6aefda5aafc2119721b39ab2baab6056669570d38c60532c4a69b0bcc0' },
  { id: 'ALY00204', file: 'aly00204-building-making-play-category-card.webp', sha256: 'c99b471cd94f8aeef0aa257d1b33def1eac4cd5223eb5e4861fcf15cc060e170' },
  { id: 'ALY00205', file: 'aly00205-blocks-construction-sets-subcategory-thumb.webp', sha256: 'd9633273a890bdd58a8589aa5470facf1281dd99c1c6d13fb2a45b702cf03826' },
  { id: 'ALY00206', file: 'aly00206-model-kits-mini-builds-subcategory-thumb.webp', sha256: 'd7ff9276b06c0e6632b9afd303c9c9befcbd6b386b6defce6e24a350ad86ddae' },
  { id: 'ALY00207', file: 'aly00207-creative-craft-kits-subcategory-thumb.webp', sha256: 'da865784a55c5642df755b857096501280ee1134ce53bba2124f66349b1939cf' },
  { id: 'ALY00208', file: 'aly00208-games-puzzles-category-card.webp', sha256: 'd6426903c56e0596c2dce34052b5d443fbef0a11a87e4c281f40ea3eac294eac' },
  { id: 'ALY00209', file: 'aly00209-board-family-games-subcategory-thumb.webp', sha256: '3e362b2734d61d473274869f593aeb0ec3165eda7f143e37695a3731149fab3b' },
  { id: 'ALY00210', file: 'aly00210-card-travel-games-subcategory-thumb.webp', sha256: '774bc6d1888bdb05a971641a0d53a6d12cc77e0e3c04652babfd288778409731' },
  { id: 'ALY00211', file: 'aly00211-jigsaw-brain-puzzles-subcategory-thumb.webp', sha256: '7fc975b053a7b412d1d43bc64caa4532a1f78c211106d0295219d0018ce577fc' },
  { id: 'ALY00212', file: 'aly00212-imaginative-role-play-category-card.webp', sha256: '4ad1590a765c8f1353a086b3ccceecbc367fe27a6c5e7e96e51be01c518e2baf' },
  { id: 'ALY00213', file: 'aly00213-dolls-dollhouses-subcategory-thumb.webp', sha256: '5c3afef49356893580b7fab9a1d70528c1a33489ac9c2f260a79c3171ac6c581' },
  { id: 'ALY00214', file: 'aly00214-action-figures-character-sets-subcategory-thumb.webp', sha256: '037587c0d2c3d12a7488a44f985bd74dbf485ad2bfc8bae5049102c6cdf7562b' },
  { id: 'ALY00215', file: 'aly00215-pretend-play-dress-up-subcategory-thumb.webp', sha256: '69d36141a43c8c683fa680c2193d9b79ebc2043e8dc62ec3c82d1b08e925bf5b' },
  { id: 'ALY00216', file: 'aly00216-early-learning-stem-category-card.webp', sha256: 'c078c0dd238bd8c9bbfb0b37b4336aac25fe413fe3217b9b8edc247103a61079' },
  { id: 'ALY00217', file: 'aly00217-early-learning-toys-subcategory-thumb.webp', sha256: '5ed17fc759a94d20190c43dd1759ebc1a44da29ed6cd5475b0571d730eef7692' },
  { id: 'ALY00218', file: 'aly00218-science-coding-robotics-subcategory-thumb.webp', sha256: '085168c1b6d56019a3461eb8d6b5d76b7abdd51e6b02a791e70d4155f9f05a07' },
  { id: 'ALY00219', file: 'aly00219-music-sound-play-subcategory-thumb.webp', sha256: 'a60eb92906d58639529e8b081f89f0c8ef9ab352efa567420cc603ab512306e5' },
  { id: 'ALY00220', file: 'aly00220-soft-toys-collectible-play-category-card.webp', sha256: '587c3bc616eb74aa2472a6bc005f599779dd9ebbb01e801235b8aa3735305ea7' },
  { id: 'ALY00221', file: 'aly00221-plush-soft-toys-subcategory-thumb.webp', sha256: '4516ad1e4d1396531225b30acb7a7bfd856bf2746134eb357b84e006d3b51474' },
  { id: 'ALY00222', file: 'aly00222-collectible-figures-miniatures-play-subcategory-thumb.webp', sha256: 'f0d76ac171ffee9df028c451b39b0479dc564c4a7446da507a1cf02705a26c8a' },
  { id: 'ALY00223', file: 'aly00223-toy-vehicles-model-trains-subcategory-thumb.webp', sha256: 'f107b60c8baa0a031d9a088b6bb5ae83e6acce1ec96fbaa7732036d03c8c95fe' },
  { id: 'ALY00224', file: 'aly00224-outdoor-play-ride-ons-category-card.webp', sha256: '4c73ac55d529992142258724e9191059c935d4e16479500fa6976bdeb289f8a4' },
  { id: 'ALY00225', file: 'aly00225-ride-ons-kids-scooters-subcategory-thumb.webp', sha256: 'f46e4948051f77ea0f725ade00c0025aa4b20e8e96497e55f6e610ac6689af0c' },
  { id: 'ALY00226', file: 'aly00226-backyard-play-climbing-subcategory-thumb.webp', sha256: 'fc23be190db5d3283ca2e13d12f178af4a3b58470653c68991c82530287668cf' },
  { id: 'ALY00227', file: 'aly00227-water-sand-garden-play-subcategory-thumb.webp', sha256: 'cc5a6245f9064007bffce9de22b9f3f663a6328e0ffa6bdcf46614a4e37550ed' },
];
