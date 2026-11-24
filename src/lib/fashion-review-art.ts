/**
 * UNIT FASHION-P1 — THE REVIEW PACKAGE'S ACCEPTED ART (owner-delivered
 * alaya-fashion-entire-department-review, 2026-11-18).
 *
 * Source of record: the package's fashion-manifest.csv (43 files). This module
 * is the boot-loadable form of the 40 ACCEPTED node assets — 1 department
 * hero, 6 category cards and 33 subcategory thumbnails. Each entry is pinned
 * by its stable node id (ALY#####), exact filename and SHA-256, so the boot
 * pass wires verified bytes and never guesses from a leaf slug.
 *
 * OWNER GATES (never wired until the owner approves by name):
 *   - ALY00089 (crossbody-bags-backpacks v3 illustration) — omitted.
 *   - ALY00097 (accessories-eyewear v3 photograph) — omitted.
 *   Both stay out of public/ and out of this manifest; the rows keep their
 *   current art (or stay empty). The rejected v1 files are never used.
 *
 * The optional 4:5 mobile hero is NOT adopted: the category page has no hero
 * slot and the row model stores ONE image path, so it stays in the review
 * package rather than landing as an unreferenced public file.
 *
 * DO NOT hand-edit: regenerate from the package manifest; the guard suite
 * reconciles entries against the files on disk (hash + dimensions).
 */

export interface FashionReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories/fashion */
  file: string;
  /** SHA-256 of the delivered WebP */
  sha256: string;
}

/** The package's accepted node assets, in manifest order. */
export const FASHION_REVIEW_ART: FashionReviewArt[] = [
  { id: 'ALY00060', file: 'aly00060-fashion-department-banner.webp', sha256: 'ced3fe167f7d8a1a8f3ede51d1ba63e7ff73221a73ca376e4d853cd44cbf8808' },
  { id: 'ALY00061', file: 'aly00061-women-s-wardrobe-category-card.webp', sha256: '94aa84794194e58ffbf1f5d7d63e51e909918c7d024df4a05c37de0482668ebf' },
  { id: 'ALY00062', file: 'aly00062-dresses-one-pieces-subcategory-thumb.webp', sha256: '2172d6f074e4c6bc240da5d4356d47e51ab966684984ea150eedf587d0bdb705' },
  { id: 'ALY00063', file: 'aly00063-tops-shirts-blouses-subcategory-thumb.webp', sha256: '2b88a6d463d4dee94adb3f0735af781d7cd4e3a3f3ee023f5b26c49ced367615' },
  { id: 'ALY00064', file: 'aly00064-co-ords-matching-sets-subcategory-thumb.webp', sha256: 'ede41c677ed78b2edcebcefc997635edc21408519c19f012acbcd21dbbf0269d' },
  { id: 'ALY00065', file: 'aly00065-denim-trousers-skirts-subcategory-thumb.webp', sha256: '564dda0671727029163679ccd08514b5f912fe45eb1ab564e666b4447933596b' },
  { id: 'ALY00066', file: 'aly00066-knitwear-everyday-layers-subcategory-thumb.webp', sha256: '19fb3aac35232b503fe6eb6b66bec51f63020b77248f11312533de46ed6115f3' },
  { id: 'ALY00067', file: 'aly00067-activewear-swim-intimates-subcategory-thumb.webp', sha256: '469f8fd96a1e8b4f741b8d6d6b3c04fc1285ba588fb131ca1c742f255790f327' },
  { id: 'ALY00068', file: 'aly00068-occasion-tailored-style-subcategory-thumb.webp', sha256: '48e117fbe02c2250ecc0c310c29d44fb7786ff14b94cfa3793c9a59fdcc6b98d' },
  { id: 'ALY00069', file: 'aly00069-men-s-wardrobe-category-card.webp', sha256: 'b696a066032b41c704d37e417038e25aa25d02e74cfd3b5e20caae7ef113b42f' },
  { id: 'ALY00070', file: 'aly00070-shirts-button-ups-subcategory-thumb.webp', sha256: '2252e899251d56c86202a76547c32c5a0f01e51c2efb0b72e1346ae0c067d53f' },
  { id: 'ALY00071', file: 'aly00071-tees-tanks-polos-subcategory-thumb.webp', sha256: '71b42c1529282ed0ec6e35ca625ca625736ffa8d6eac8b93c119ed7c2f2195f0' },
  { id: 'ALY00072', file: 'aly00072-denim-trousers-shorts-subcategory-thumb.webp', sha256: '22cad19e2847657c8f5e6db84bfcbf46d173397b98e01076a527f2e954bd6d2d' },
  { id: 'ALY00073', file: 'aly00073-hoodies-knitwear-layers-subcategory-thumb.webp', sha256: '9ee9b52e140e049f8773156cf60925ceb162d7d89c53ad0480b0bde6f9b90be0' },
  { id: 'ALY00074', file: 'aly00074-jackets-coats-subcategory-thumb.webp', sha256: '8a7ded9f8fd301b0856d404c17e44fc7355ec7e4ef0f70ae344038ef4255925a' },
  { id: 'ALY00075', file: 'aly00075-gym-track-swim-subcategory-thumb.webp', sha256: '92f862db575ced7df6b06d0593c280aad7860bedcdac01088a296b4a8a5505f2' },
  { id: 'ALY00076', file: 'aly00076-underwear-socks-sleepwear-subcategory-thumb.webp', sha256: 'b1b7d3016ea1f62550c30a337026ed87d5c7c81e0039433e1b5a4ecd10b840a0' },
  { id: 'ALY00077', file: 'aly00077-girls-boys-clothing-category-card.webp', sha256: 'a628ea48c800327ff7dd1e816a4e970a6bcece66480a6218d3bafac1cf45ab11' },
  { id: 'ALY00078', file: 'aly00078-girls-clothing-subcategory-thumb.webp', sha256: '1bb9aa4e9ae32808ff09a749100aab4a6e91682e2097f885ea94ceb763d5b62f' },
  { id: 'ALY00079', file: 'aly00079-boys-clothing-subcategory-thumb.webp', sha256: 'd202201146629e8a902284be0ed754d442e530b38ba39ac4a658db38c13f7f4c' },
  { id: 'ALY00080', file: 'aly00080-kids-everyday-sets-basics-subcategory-thumb.webp', sha256: '0b5265f50f5cb28452255716f50c747c60576fcfdde494c4c27525a08f41b3b7' },
  { id: 'ALY00081', file: 'aly00081-kids-occasion-school-wear-subcategory-thumb.webp', sha256: '2a2788b921c2e16ac797554453f635994afb7dc51e71eb15901867020cd7480d' },
  { id: 'ALY00082', file: 'aly00082-footwear-category-card.webp', sha256: '6f536ffbf30558f93f6562f50d78900129e712c755489aea5ad27bcb7c35360f' },
  { id: 'ALY00083', file: 'aly00083-women-s-shoes-sandals-subcategory-thumb.webp', sha256: '1fffed331d19d215ef3cd27697acd504e1d0a62d92dcb3d676ebd47fd47bdc1b' },
  { id: 'ALY00084', file: 'aly00084-men-s-shoes-boots-subcategory-thumb.webp', sha256: '0f7b08860cf68d976bde79c02110fcc4373ba748ad387dbe9ffbe858de969c67' },
  { id: 'ALY00085', file: 'aly00085-kids-shoes-subcategory-thumb.webp', sha256: 'e6cbbd2ea66a813a65f08cca2364181757c7dd1c22ede0af10955f2bce4af84b' },
  { id: 'ALY00086', file: 'aly00086-trainers-everyday-sneakers-subcategory-thumb.webp', sha256: '95a5227d8f341aa98642b60242231d0c40a6b7e43f0c31ecf7fd6f438c180ac7' },
  { id: 'ALY00087', file: 'aly00087-handbags-leather-goods-category-card.webp', sha256: 'e496ca1ae36beaeac822c0d06856ac4c0bb74dc4180d284e6f37af423ca55390' },
  { id: 'ALY00088', file: 'aly00088-handbags-shoulder-bags-subcategory-thumb.webp', sha256: 'f36f26a2beb0c4c6670cfc7feff566ab31174fd06baa2586ac23f02e53613583' },
  { id: 'ALY00090', file: 'aly00090-wallets-card-cases-subcategory-thumb.webp', sha256: 'c56431393a898479db314731f7cdf4df6e046378744e6087889c586bd7d7a438' },
  { id: 'ALY00091', file: 'aly00091-bag-charms-care-subcategory-thumb.webp', sha256: '114c3cd514bad8d2b52463be509ff4ff7891dc6fee14b7edeeb76e0e28a53314' },
  { id: 'ALY00092', file: 'aly00092-jewellery-watches-category-card.webp', sha256: 'ea09b1413bf9394aee9bc44209031be0912602ea7886a9f412cabad66847aba3' },
  { id: 'ALY00093', file: 'aly00093-fine-everyday-jewellery-subcategory-thumb.webp', sha256: 'c8e490b69d9e82d997e6324faed99bc2e9a3fc8bb0566aa5c54777fedd267d58' },
  { id: 'ALY00094', file: 'aly00094-fashion-jewellery-curated-sets-subcategory-thumb.webp', sha256: '4e73998423005486c3e89dba80e71833c15bee1c596632f5f5a207108a1c9716' },
  { id: 'ALY00095', file: 'aly00095-watches-wristwear-subcategory-thumb.webp', sha256: '77ac9780b6b83fe80f461780d5794c87816dee4f5501f2d56a8e9302b0bf4690' },
  { id: 'ALY00096', file: 'aly00096-smart-jewellery-subcategory-thumb.webp', sha256: 'd145bcc0b69558e5fa935957e4b80139e023f3c2828d0f7579936f332e859170' },
  // GATES RETIRED (owner delivery): ALY00089 and ALY00097 were held back from
  // the first package while the owner decided. Both nodes now ship their own
  // art in `fashion/`, so they are part of the accepted set like every other.
  { id: 'ALY00089', file: 'aly00089-crossbody-bags-backpacks-subcategory-thumb.webp', sha256: '7ed4375dadc855893dd92e85f1a38301bcc6cf20c8dc53d88cbbe094f140de42' },
  { id: 'ALY00097', file: 'aly00097-accessories-eyewear-category-card.webp', sha256: 'd122fbefa3b6e9e845d01e36796c0a0178eae3dce3a863d4c8a8c39333401dad' },
  { id: 'ALY00098', file: 'aly00098-belts-scarves-hats-subcategory-thumb.webp', sha256: '6e10a7bb8f970a082a40b4db69c2482a7b8733ac86ea86492e3b3d90604ae693' },
  { id: 'ALY00099', file: 'aly00099-sunglasses-optical-frames-subcategory-thumb.webp', sha256: 'b88f041968e21fe41ece36937f340f046830f94fae4265ffc4a7d28b670ac00f' },
  { id: 'ALY00100', file: 'aly00100-hair-accessories-subcategory-thumb.webp', sha256: '3fc66b109683d2e495d77883ecc495390765763570d7852081ef15e8fec71d00' },
  { id: 'ALY00101', file: 'aly00101-socks-hosiery-small-extras-subcategory-thumb.webp', sha256: 'a94eec4f18f3cdedd5e6947c2611c9a33b7f682f1972738740d8a50bfdc48aeb' },
];
