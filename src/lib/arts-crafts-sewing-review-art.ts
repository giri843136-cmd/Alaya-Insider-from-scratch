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
  { id: 'ALY00285', file: 'aly00285-arts-crafts-sewing-department-banner.webp', sha256: '858a30a0187c4bd53a05d06ea45301513ca060d982ad661fc985a44873df3ced' },
  { id: 'ALY00286', file: 'aly00286-drawing-painting-category-card.webp', sha256: '95c6d93d0ff54c1dd683fef908589cdadcfb0c7e0b36147ddb81118863a76bbf' },
  { id: 'ALY00287', file: 'aly00287-drawing-illustration-subcategory-thumb.webp', sha256: '5cb3b5dfb533c584870f5d705f5fa9b37a4035c51c8a752d79497929989eddd9' },
  { id: 'ALY00288', file: 'aly00288-paints-brushes-canvases-subcategory-thumb.webp', sha256: '1cc59e0a7b2dbd26dee80d2e7b9161f78fcd6efd7bd2fbb273eb382b2cb54b49' },
  { id: 'ALY00289', file: 'aly00289-printmaking-mixed-media-subcategory-thumb.webp', sha256: '6388c7683d2116afb9853a2255af6d9036532cfc7fc499081e8310b785db336f' },
  { id: 'ALY00290', file: 'aly00290-paper-journaling-creative-work-category-card.webp', sha256: '0325e5f79eacc72b12f4d1b56e2d897b5d4fe40d8147a3bf1de0f18b885efe4f' },
  { id: 'ALY00291', file: 'aly00291-journals-creative-planning-subcategory-thumb.webp', sha256: '870a2b825f2325a30a8d42e30ae9e48ff9f6fa8448160e76497ff4cdd99305f3' },
  { id: 'ALY00292', file: 'aly00292-scrapbooking-memory-keeping-subcategory-thumb.webp', sha256: 'd84bde07dd5bb176564acf10f030425b379be6b902999fe4fd9005b5b613f2f7' },
  { id: 'ALY00293', file: 'aly00293-paper-craft-card-making-subcategory-thumb.webp', sha256: '6c2497826213e2e08fb3bb2173b26662370923244994966b633f0b8506c7fe6b' },
  { id: 'ALY00294', file: 'aly00294-sewing-fabric-category-card.webp', sha256: '67e9796df5e72c4781195f6cfbaf2088170a7df44e177990bd9e5cc76360d690' },
  { id: 'ALY00295', file: 'aly00295-fabric-sewing-patterns-subcategory-thumb.webp', sha256: '534053158aaad0010bd6bed73aa84f9bcc4c289e42cdda5a6fae9068fa8e4a2e' },
  { id: 'ALY00296', file: 'aly00296-thread-needles-notions-subcategory-thumb.webp', sha256: 'c8f9fbd8ae3d0f4ffd72279d9d1f9f10284d10ad9c9acf1ecb556c6675c70f0b' },
  { id: 'ALY00297', file: 'aly00297-sewing-machines-accessories-subcategory-thumb.webp', sha256: 'eda298f1816f7d2d6b1b2226e52ee18a5c59202404e6c1decb5a300c5696dbc1' },
  { id: 'ALY00298', file: 'aly00298-yarn-fibre-arts-category-card.webp', sha256: '828f214e5841102b2f6e5a3967858b78ad2fc5a3a297bfb978c04bbae22671a8' },
  { id: 'ALY00299', file: 'aly00299-yarn-knitting-subcategory-thumb.webp', sha256: '21e10d4c755d8da207304a1074606c25a697228bd21a7444b69ae52ec42556c9' },
  { id: 'ALY00300', file: 'aly00300-crochet-fibre-craft-subcategory-thumb.webp', sha256: '42d7e1648016e6764c999f6a85bc019a4e02595e45f0db397ca5487013826305' },
  { id: 'ALY00301', file: 'aly00301-embroidery-needlecraft-subcategory-thumb.webp', sha256: '15e3f5be04cdacf34d24dee8815f97899dafb9e34d146ef5711c21725a26049c' },
  { id: 'ALY00302', file: 'aly00302-jewellery-making-beading-category-card.webp', sha256: 'dd50c4ddae8dfff41154d23bb235d8fc283cc19f7a131a9b7b457d55eea66c83' },
  { id: 'ALY00303', file: 'aly00303-beads-charms-gemstones-subcategory-thumb.webp', sha256: '9b690b024baf257c17ef5780b16368d0bf11a67da825c35b157d1eaa8f9549f0' },
  { id: 'ALY00304', file: 'aly00304-findings-wire-jewellery-tools-subcategory-thumb.webp', sha256: '3bb14000be5703335c2a761c6a7c7d3b604b5a7e5b3c156824463c1b35da9400' },
  { id: 'ALY00305', file: 'aly00305-jewellery-display-packaging-subcategory-thumb.webp', sha256: 'abe8b7c9514fcb0608ce597aa58526ced911f2c1619a6f66dfa292b4ed37e6d0' },
  { id: 'ALY00306', file: 'aly00306-models-maker-kits-category-card.webp', sha256: 'bcaa0d98d14ddb6db435a243a90543005615923b3b77e2b1ef5aebf7e47804f8' },
  { id: 'ALY00307', file: 'aly00307-model-kits-miniatures-subcategory-thumb.webp', sha256: 'f22bc8a25711b3354bc96d27be5f5983d28cd71c1b77b6ee8847f9e040a9f76d' },
  { id: 'ALY00308', file: 'aly00308-3d-printing-maker-supplies-subcategory-thumb.webp', sha256: '7c87b3abf8f076cff79b454c47a2f84fb1feb0fa5e617f1604a0e4417fc7013b' },
  { id: 'ALY00309', file: 'aly00309-sculpting-forming-materials-subcategory-thumb.webp', sha256: 'cd152f9f86ae55aadaf678aba4d2cc942a884041213ace35fc03cea0554d6b75' },
  { id: 'ALY00310', file: 'aly00310-studio-tools-storage-category-card.webp', sha256: 'bd0baa30c2f4ea0ab2168735d0cc82d13e17a5ec7bab06d46ad717194002a122' },
  { id: 'ALY00311', file: 'aly00311-cutting-measuring-adhesives-subcategory-thumb.webp', sha256: 'a855f937d6f442a517eb6d9a2f5835f6b47dc769ad48ba407bf6ea55f4b5214e' },
  { id: 'ALY00312', file: 'aly00312-art-craft-storage-subcategory-thumb.webp', sha256: '5354869d3ca611e60686d9f0748a02336e22ef1fa04108ddd5fc5344fca6b345' },
];
