/**
 * Collectibles, Art & Handmade — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
 *
 * 24 assets: 1 department banner, 6 category cards and
 * 17 subcategory thumbnails, all flat under public/images/categories.
 * The 6 wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface CollectiblesReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const COLLECTIBLES_REVIEW_ART: CollectiblesReviewArt[] = [
  { id: 'ALY00400', file: 'aly00400-collectibles-art-handmade-department-banner.webp', sha256: '3f8aeb4333bd24c569bd72d13a02ee8d6aff8ef8ab3c2fa22fe0dfc513aed5b3' },
  { id: 'ALY00401', file: 'aly00401-original-art-prints-category-card.webp', sha256: '7fb6553eb709090ce6c7e5889455a2f03910284d1fd4b928d070064206daffdd' },
  { id: 'ALY00402', file: 'aly00402-original-paintings-works-on-paper-subcategory-thumb.webp', sha256: '332f5acddc47320df3180428223cd31823fbe5e73782438fcfa98726c69d6272' },
  { id: 'ALY00403', file: 'aly00403-art-prints-photography-subcategory-thumb.webp', sha256: 'fedcc3e674e6209d1c01ba222f137c1a54f47040c115f6deb9683e3274055a55' },
  { id: 'ALY00404', file: 'aly00404-sculpture-art-objects-subcategory-thumb.webp', sha256: 'a55cf8c0f623fa131e091e52ef2efd86e5e1339d78227860eeca73ee8aa9efc3' },
  { id: 'ALY00405', file: 'aly00405-handmade-artisan-objects-category-card.webp', sha256: 'e45f6db3adf54e942782c32fc4f784e64f499e3560e31bc63488e34cd3c12008' },
  { id: 'ALY00406', file: 'aly00406-handcrafted-home-accents-subcategory-thumb.webp', sha256: '55698fb3766ae07a2fa17e4e10a21890f4054cf76e29b5502fadc9a1be6cb861' },
  { id: 'ALY00407', file: 'aly00407-wearable-handmade-finds-subcategory-thumb.webp', sha256: '80fabb16e2af60ecb2e805d86769deac30dcd3644a7e58a9436e70e9af01b579' },
  { id: 'ALY00408', file: 'aly00408-personalised-keepsakes-subcategory-thumb.webp', sha256: 'b611bb99ca0d514d22ac6f5ad30cb303eff23499c12941220709680092a9dd97' },
  { id: 'ALY00409', file: 'aly00409-vintage-design-collectibles-category-card.webp', sha256: '9c2f02f6794288b0e6634b42da185a14ffdc20d0b77fd747880ba8d0125cc34d' },
  { id: 'ALY00410', file: 'aly00410-vintage-home-table-objects-subcategory-thumb.webp', sha256: '99ac818af70531c2d32ae0bb028499a424cd7056c1b4c5191b9e6448890af60c' },
  { id: 'ALY00411', file: 'aly00411-rare-books-paper-collectibles-subcategory-thumb.webp', sha256: '7746f3ce4557cda33c742202f6653b7fbfbf59069fdad47ecc374abf93eb1b3b' },
  { id: 'ALY00412', file: 'aly00412-design-classics-ephemera-subcategory-thumb.webp', sha256: '12d5428a63606b86f9508dd2a891af3ee0fb68583371ee9c623bcf90540c1039' },
  { id: 'ALY00413', file: 'aly00413-cards-coins-memorabilia-category-card.webp', sha256: '0667a8ecf15638135fe7949a64ce9880666e9ca794ba4aa50622e95561c199b8' },
  { id: 'ALY00414', file: 'aly00414-trading-cards-collector-albums-subcategory-thumb.webp', sha256: '665245862ed94c144f0c33f34d3d9f41d45c8c56ac6115c651a0ebc990c19661' },
  { id: 'ALY00415', file: 'aly00415-coins-commemorative-pieces-subcategory-thumb.webp', sha256: '2ab6e58c2b983e992e702b31b39068704190337b4e13be1abe4a9dbdec63d7d9' },
  { id: 'ALY00416', file: 'aly00416-sports-music-memorabilia-subcategory-thumb.webp', sha256: '2ad8ce4fca694c148165f34f56e448d39d47e1f949c2028dbeb11bfb54266cc8' },
  { id: 'ALY00417', file: 'aly00417-pop-culture-figures-category-card.webp', sha256: 'b74ae6123efe41bfd3acb6e3815d84ef9bd788e0ee39a0f5ed291b2454a765e2' },
  { id: 'ALY00418', file: 'aly00418-collectible-figures-miniatures-subcategory-thumb.webp', sha256: '9bcc90d8fe0918aaacfd49b2e3a94792c777448f005f4ade5f0dfb55150653c5' },
  { id: 'ALY00419', file: 'aly00419-entertainment-collectibles-subcategory-thumb.webp', sha256: '109b8aac45396396ed8fa573b15aac9ae1d060fbc6656ad4e7c41f612da87f08' },
  { id: 'ALY00420', file: 'aly00420-collectible-toys-plush-subcategory-thumb.webp', sha256: '5100385dcb4998bcec9664660ba26133a3ded8cc7d9a8d6a522a95f31a30dbf0' },
  { id: 'ALY00421', file: 'aly00421-collecting-display-care-category-card.webp', sha256: '00ea2e5aa97d811256080afaa1b4c0937fb99151a4cb27f20d5d3b1c16fdfdf1' },
  { id: 'ALY00422', file: 'aly00422-display-cases-stands-subcategory-thumb.webp', sha256: '74862c040adf5329001c454527c280418835f81ac2649aac02522a627cceadb5' },
  { id: 'ALY00423', file: 'aly00423-archival-storage-protection-subcategory-thumb.webp', sha256: 'ab21dba36962ecb6084110371525320d57611049292c4faf33cb4cfb7624a46b' },
];
