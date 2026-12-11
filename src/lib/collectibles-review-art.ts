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
  { id: 'ALY00400', file: 'aly00400-collectibles-art-handmade-department-banner.webp', sha256: '01e770a589891da7dedaf53b6fc041c310ef4e243cde6aef16300e36336e9afc' },
  { id: 'ALY00401', file: 'aly00401-original-art-prints-category-card.webp', sha256: 'bc1950e18dedcef973bcbc47d5f413b0c0b3679a85e78db47f358beb693e5ee6' },
  { id: 'ALY00402', file: 'aly00402-original-paintings-works-on-paper-subcategory-thumb.webp', sha256: 'a33ad8ad8d332096b30ea3a8a3cc813724d50f32aed5c68c59d54321ef0fc95e' },
  { id: 'ALY00403', file: 'aly00403-art-prints-photography-subcategory-thumb.webp', sha256: '6e635bebbe53e5db6130d2ad105a323976ed463020f265f2068473cca4b0190f' },
  { id: 'ALY00404', file: 'aly00404-sculpture-art-objects-subcategory-thumb.webp', sha256: '7051c7c5f93b7707cd8feb3a7cb9f0000662d854b49fa6c0a4bf643107fc48d3' },
  { id: 'ALY00405', file: 'aly00405-handmade-artisan-objects-category-card.webp', sha256: '05a50fca04aa568529e07b9ae95e14ca6fd0547dbecacbdcb66c6066ca57646e' },
  { id: 'ALY00406', file: 'aly00406-handcrafted-home-accents-subcategory-thumb.webp', sha256: '24fcf88b9eef0fc8d51474df37c4b9404e4a92b5df8b490edf95cc0df667e93d' },
  { id: 'ALY00407', file: 'aly00407-wearable-handmade-finds-subcategory-thumb.webp', sha256: '25658c098be9f7203fbb818ea0f2d5b6affbad87f4db3e5dae29fc4cde067ab8' },
  { id: 'ALY00408', file: 'aly00408-personalised-keepsakes-subcategory-thumb.webp', sha256: '2e756da955378bdeb5d600649a013aa82176ee3024bbd5ec2889f163aff7d232' },
  { id: 'ALY00409', file: 'aly00409-vintage-design-collectibles-category-card.webp', sha256: 'fbcda0b4f379e0b72a9d24b5415e00861c08bd9b497e7b371d8f80566a66f07f' },
  { id: 'ALY00410', file: 'aly00410-vintage-home-table-objects-subcategory-thumb.webp', sha256: 'd6279fe03b659c8c5e95e7d48ef152b1099a6909b6f677889e1b6ee52f3e83eb' },
  { id: 'ALY00411', file: 'aly00411-rare-books-paper-collectibles-subcategory-thumb.webp', sha256: 'd2ddee03deff6c467c8cff5f6c9e353c34449c6c2702ce69ebcfbc1301f3cae9' },
  { id: 'ALY00412', file: 'aly00412-design-classics-ephemera-subcategory-thumb.webp', sha256: 'ea70162bc263ef970c2f9ced663871d9521c604cc07daaec5fae924103c5251f' },
  { id: 'ALY00413', file: 'aly00413-cards-coins-memorabilia-category-card.webp', sha256: '995b450584c958dd5624f02050e9045ab3e7565701a20d88f1ccf2e3b277d83d' },
  { id: 'ALY00414', file: 'aly00414-trading-cards-collector-albums-subcategory-thumb.webp', sha256: '3acc1cfb0e5756f88795b9c362ec84305f2b87bae43646b10894d1099e798252' },
  { id: 'ALY00415', file: 'aly00415-coins-commemorative-pieces-subcategory-thumb.webp', sha256: '5ba2ca47775ecc721034ba186465ca643340704463cf61be1cf0afb24521ed85' },
  { id: 'ALY00416', file: 'aly00416-sports-music-memorabilia-subcategory-thumb.webp', sha256: '782552732913a927dc2144b7e691fbfdee33ef4e6c42a2bf2b587f52beef3abb' },
  { id: 'ALY00417', file: 'aly00417-pop-culture-figures-category-card.webp', sha256: 'ea7cebe5036cf0b739f021f3dd7645ad9a9a32bfece9cb436d06b6777cc92cc2' },
  { id: 'ALY00418', file: 'aly00418-collectible-figures-miniatures-subcategory-thumb.webp', sha256: 'c03323125ff9509e465e72b079b90241b2affec94c15967e9bec8d9d871e7ef9' },
  { id: 'ALY00419', file: 'aly00419-entertainment-collectibles-subcategory-thumb.webp', sha256: '8677ef6d108c6c74e5460658cf0769b00477bae81a7586bccff522a13a56afe7' },
  { id: 'ALY00420', file: 'aly00420-collectible-toys-plush-subcategory-thumb.webp', sha256: '11284ac9deac2c61faec0e5fd81c1a878df03eabfa69713908033dec3f1d0789' },
  { id: 'ALY00421', file: 'aly00421-collecting-display-care-category-card.webp', sha256: 'ba787ea9c2a3e8ccd3643cde6ddcdf00b220f001f9db0316e3a4e5dc0c22608c' },
  { id: 'ALY00422', file: 'aly00422-display-cases-stands-subcategory-thumb.webp', sha256: '54695cd4895310eb116a6031698cfc5a8da9abb73ba99d6aea8ef0f9f2108532' },
  { id: 'ALY00423', file: 'aly00423-archival-storage-protection-subcategory-thumb.webp', sha256: '2f149fabe30825e34015ba855ea5c2ec3ed02283f72cfb630bd064e6cc0b6586' },
];
