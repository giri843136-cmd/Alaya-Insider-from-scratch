/**
 * Appliances & Climate — the owner's reviewed category-image set.
 *
 * 23 assets: the pre-V2 department banner (unchanged, included for
 * completeness), 5 category cards and 17 subcategory thumbnails.
 *
 * Source of record: the package manifest. Each entry is pinned by its stable
 * node id (ALY#####), exact filename and SHA-256, so the boot pass wires only
 * verified bytes. Generate with the manifest; do not hand-edit.
 */

export interface AppliancesArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories/home-appliances */
  file: string;
  /** SHA-256 of the delivered WebP */
  sha256: string;
}

export const APPLIANCES_REVIEW_ART: AppliancesArt[] = [
  { id: 'ALY00037', file: 'aly00037-home-appliances-department-banner.webp', sha256: 'f588b896c3fb0e1a1ea2b069e751e914ec433fccf5832609c69acf51d2505752' },
  { id: 'ALY00038', file: 'aly00038-kitchen-appliances-category-card.webp', sha256: 'aeb1e2d7c847ce6e9558ad6df9e2739b06047cd8fa5aa9266819f7fe48f8077b' },
  { id: 'ALY00039', file: 'aly00039-food-preparation-appliances-subcategory-thumb.webp', sha256: '86f25c20ed89f808c8a7966d03a5f92215863b9189c58e8c8bf8fcbf96e44414' },
  { id: 'ALY00040', file: 'aly00040-countertop-cooking-subcategory-thumb.webp', sha256: '8f1d58a59ed75475184e4057e521c052b9587f3c588713a94400ac933ca9b492' },
  { id: 'ALY00041', file: 'aly00041-coffee-tea-beverage-makers-subcategory-thumb.webp', sha256: 'b8e56b7deee4d606efd36eaae48cf1f19243ecdf30223c83ae3e7211d2926bec' },
  { id: 'ALY00042', file: 'aly00042-water-purifiers-dispensers-subcategory-thumb.webp', sha256: 'c8f6540f8bd8f00e7f525a3b8b3909b34e7cbdcc175b37021aee19b6655ea08e' },
  { id: 'ALY00043', file: 'aly00043-major-home-appliances-category-card.webp', sha256: '63f5b2ee678a86f081f52cda016e4ae425dc9fc531529b3d9aeaa37ccbdbb267' },
  { id: 'ALY00044', file: 'aly00044-refrigerators-freezers-subcategory-thumb.webp', sha256: '2ff7f241bafb68946f03c699eb9984dd0a7967976c714171fb062e22e6c17e8d' },
  { id: 'ALY00045', file: 'aly00045-cooking-ranges-built-in-ovens-subcategory-thumb.webp', sha256: '88cfd20314b73ab5ff6e01709680d96fd12ae162b08fd70963f1a11ca766d77e' },
  { id: 'ALY00046', file: 'aly00046-dishwashers-kitchen-fixtures-subcategory-thumb.webp', sha256: '0fb3fbf1b9a1771cccfc7528cdf85255ceeab6d6e45632678b4b4bf955af7a1b' },
  { id: 'ALY00047', file: 'aly00047-laundry-fabric-care-category-card.webp', sha256: '4007ec8ad3d6bc1118c892cc7b8ee3e9db9b866f76d1c405bc695599bbdd0756' },
  { id: 'ALY00048', file: 'aly00048-washing-machines-washer-dryers-subcategory-thumb.webp', sha256: '52109d58e1c50db470e6efc8aa30c651c69ea138e9cd9e67528f8d66b82f3bd3' },
  { id: 'ALY00049', file: 'aly00049-clothes-dryers-subcategory-thumb.webp', sha256: '39503725ce613c58c1216c9d30e7e4726c1b22b89b483ae319474228f9758026' },
  { id: 'ALY00050', file: 'aly00050-irons-garment-steamers-subcategory-thumb.webp', sha256: 'cb5ff3c8b4221bfb88d74fab520edcc67667610a17b3c81968089edb6266e1af' },
  { id: 'ALY00051', file: 'aly00051-air-climate-category-card.webp', sha256: '804b0e6d9d678850b74910f3ceb4d771012ff3822678c45bc36b3619afeb1813' },
  { id: 'ALY00052', file: 'aly00052-air-conditioners-subcategory-thumb.webp', sha256: '46d73d4d71fef346fec5916f391541565081fbade3b9cbf491df3f04e6b1a5bd' },
  { id: 'ALY00053', file: 'aly00053-fans-air-coolers-subcategory-thumb.webp', sha256: '372ef1edfc165f6f3d00c1570bfbe347eba27e4d17eb252d905add3bd746c142' },
  { id: 'ALY00054', file: 'aly00054-heating-room-climate-subcategory-thumb.webp', sha256: '7aae241f16577b279c5f62b4784e58573586f26144dc08669e3d1bdaf47f322e' },
  { id: 'ALY00055', file: 'aly00055-air-purifiers-filters-subcategory-thumb.webp', sha256: 'f6115e8450978cf33b5e3966cf72083c1ee5a0c670c9aeb18fc356c45463ab18' },
  { id: 'ALY00056', file: 'aly00056-floor-home-care-appliances-category-card.webp', sha256: '90c280e4fe71211a1db9bb876a8696748353af0c39516c2761631d178621dc98' },
  { id: 'ALY00057', file: 'aly00057-vacuum-cleaners-subcategory-thumb.webp', sha256: '66f19e76e674ed0a27077ab1963c4e3e21dbe28435aeada0241f82e476477dcb' },
  { id: 'ALY00058', file: 'aly00058-floor-cleaning-machines-subcategory-thumb.webp', sha256: '3a4aad42c5459ce90129d7163708197f2cad1b53bede331093c40e6310886974' },
  { id: 'ALY00059', file: 'aly00059-small-home-care-appliances-subcategory-thumb.webp', sha256: '212a53a0e3f9de64025cb60433702b92f80d4637d301d6e9978fda20ebb728cd' },
];
