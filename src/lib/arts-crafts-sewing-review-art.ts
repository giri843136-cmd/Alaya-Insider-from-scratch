/**
 * Arts, Crafts & Sewing — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
 *
 * 28 assets: 1 department banner, 7 category cards and
 * 20 subcategory thumbnails, all flat under public/images/categories.
 * The 7 wide category-banner files are not adopted: the row model stores ONE image
 * and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface ArtsCraftsSewingReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const ARTS_CRAFTS_SEWING_REVIEW_ART: ArtsCraftsSewingReviewArt[] = [
  { id: 'ALY00285', file: 'aly00285-arts-crafts-sewing-department-banner.webp', sha256: '7ed0306e11ee7296440debbc4d4416a0db1bee966997559c4cb8ae961cbac45c' },
  { id: 'ALY00286', file: 'aly00286-drawing-painting-category-card.webp', sha256: '4516e3216bef4e965c91f7706eb6e182645bbe3b999be6fed13434ed285f293d' },
  { id: 'ALY00287', file: 'aly00287-drawing-illustration-subcategory-thumb.webp', sha256: '3fb29353192bd673745c3a53166f85b444b61a7945d111e3a6cd08a2c8334c9c' },
  { id: 'ALY00288', file: 'aly00288-paints-brushes-canvases-subcategory-thumb.webp', sha256: '14b9958aa27cd73d6c8722bfe435b0249d80aa4806087f874a1896e220eada94' },
  { id: 'ALY00289', file: 'aly00289-printmaking-mixed-media-subcategory-thumb.webp', sha256: '6f181c129eafa15f8fb95e8fd299f3edd2c2cb7af4bed57111c5b7fd00fb7e8a' },
  { id: 'ALY00290', file: 'aly00290-paper-journaling-creative-work-category-card.webp', sha256: '4bc94dec7cceeb2bc723b1d54a8c49822e91a40af9f35e524b04b8195eb2fcae' },
  { id: 'ALY00291', file: 'aly00291-journals-creative-planning-subcategory-thumb.webp', sha256: 'e5b56756133939d9adf1bdc6a00109e82ed22415655e9806657ad249a9be6113' },
  { id: 'ALY00292', file: 'aly00292-scrapbooking-memory-keeping-subcategory-thumb.webp', sha256: 'd87a0cf276c7a424f47165e14114c3628b1372ca4eae062045f20239c0f2db3f' },
  { id: 'ALY00293', file: 'aly00293-paper-craft-card-making-subcategory-thumb.webp', sha256: 'e3e7f6bed7669498c562ef76d6191cf4bef69aaef4a0a329dbb44f97f3e0d4fb' },
  { id: 'ALY00294', file: 'aly00294-sewing-fabric-category-card.webp', sha256: '1c663fbfb7250b68418f650c9dc4c7623303a264a23c95657af38d1c8a2708b8' },
  { id: 'ALY00295', file: 'aly00295-fabric-sewing-patterns-subcategory-thumb.webp', sha256: 'c1508f625d0676fd9a5821cc4a468b0577729fcc266f6886e81e44838e351fce' },
  { id: 'ALY00296', file: 'aly00296-thread-needles-notions-subcategory-thumb.webp', sha256: '00cec7bd0986c7b56e8591ef5d8ce7fd5f2f04c82e0d51ce6afb3914450f65f4' },
  { id: 'ALY00297', file: 'aly00297-sewing-machines-accessories-subcategory-thumb.webp', sha256: 'e7a11c11c93ae1364175d7f0adcc24f08b4411153114670b1df6c2dac60a9548' },
  { id: 'ALY00298', file: 'aly00298-yarn-fibre-arts-category-card.webp', sha256: 'c6fd29033fce322ac7e562cc22753abb5a4e966da441929cfd46e5a96660104f' },
  { id: 'ALY00299', file: 'aly00299-yarn-knitting-subcategory-thumb.webp', sha256: '41bdf43dbce22ce753d326d721a49ec9923ed20d996f096c75efc810981eea64' },
  { id: 'ALY00300', file: 'aly00300-crochet-fibre-craft-subcategory-thumb.webp', sha256: '4f5c53bd683b30e85bd88825ff785b3abd7d09043f44002a91a9e30f7c341dab' },
  { id: 'ALY00301', file: 'aly00301-embroidery-needlecraft-subcategory-thumb.webp', sha256: 'f549fa1eba71f4d7a3528a4946a8b499c5634cc63db64b9d80e072c9e820a984' },
  { id: 'ALY00302', file: 'aly00302-jewellery-making-beading-category-card.webp', sha256: 'b277ec7c8f24a8c5ef0490f51fe36a3ec9678a069c9c286de35c0db721130fc0' },
  { id: 'ALY00303', file: 'aly00303-beads-charms-gemstones-subcategory-thumb.webp', sha256: 'bff54ab0c60a53a97537657205d5f1d9dc946d96bfa5a21040dd2e2eb3d27f05' },
  { id: 'ALY00304', file: 'aly00304-findings-wire-jewellery-tools-subcategory-thumb.webp', sha256: 'c155bdc19699e4f87f7e4481a6d5b748ef0fcde31ff9e19cdf3dd53fb0457dac' },
  { id: 'ALY00305', file: 'aly00305-jewellery-display-packaging-subcategory-thumb.webp', sha256: '53bc063d971e081283aa9807003ee72fc33b395aeab058dcb8f930cb6772f7c2' },
  { id: 'ALY00306', file: 'aly00306-models-maker-kits-category-card.webp', sha256: '2970e6620517ba6b617b2b6fed72a0e0c1980637fc6e11dc93358bf62b63737c' },
  { id: 'ALY00307', file: 'aly00307-model-kits-miniatures-subcategory-thumb.webp', sha256: '55214f2c56b561435f8e9cdd7bd3e43b9d8ed77dd57184e70aa1e04a61821e07' },
  { id: 'ALY00308', file: 'aly00308-3d-printing-maker-supplies-subcategory-thumb.webp', sha256: 'df29b805342468a5105e9f6b549fbb910077d8ed0d889c126d798a62908f3f54' },
  { id: 'ALY00309', file: 'aly00309-sculpting-forming-materials-subcategory-thumb.webp', sha256: '4f8ca4306fb01e3bcb79c40b21a8fa43d4f7c73cbaa416285f89f3a0859af581' },
  { id: 'ALY00310', file: 'aly00310-studio-tools-storage-category-card.webp', sha256: '065d91604c761aa2da35410e0733e4201ff844a640dff320c2fdb4137900c5b1' },
  { id: 'ALY00311', file: 'aly00311-cutting-measuring-adhesives-subcategory-thumb.webp', sha256: 'af0562c488129365e8fbc77482d38388261f6d2ab04dab3c186d2554c3ad5774' },
  { id: 'ALY00312', file: 'aly00312-art-craft-storage-subcategory-thumb.webp', sha256: 'e3af30ae97354131f767d8020ed155b5e57044836e5cb46a4a90f732976a34fe' },
];
