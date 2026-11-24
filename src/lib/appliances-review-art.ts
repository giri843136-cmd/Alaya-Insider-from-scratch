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
  { id: 'ALY00037', file: 'aly00037-home-appliances-department-banner.webp', sha256: '969fa2ff7782c3c90008818697d217e85a627602641d8498bfaa2107414a834a' },
  { id: 'ALY00038', file: 'aly00038-kitchen-appliances-category-card.webp', sha256: '2ed1191c0d4a65be47bef348e4e65fda3b66fd1f915af18fc2dbd0ca74fb9101' },
  { id: 'ALY00039', file: 'aly00039-food-preparation-appliances-subcategory-thumb.webp', sha256: '4a8d2bab30bd81881250dae54c4391b40fbe6b0b52a96b923eb70339bc6c08fa' },
  { id: 'ALY00040', file: 'aly00040-countertop-cooking-subcategory-thumb.webp', sha256: '4898bfdd55b40e29b57c5e58649b218d7fa09230da82e2e5adb44ffbabe74347' },
  { id: 'ALY00041', file: 'aly00041-coffee-tea-beverage-makers-subcategory-thumb.webp', sha256: '6d74ed04867f0ddd5439f264c87e4676ebe71102672540d8be773f1620156626' },
  { id: 'ALY00042', file: 'aly00042-water-purifiers-dispensers-subcategory-thumb.webp', sha256: 'ebff22cff0f7ce1b3fd9c8a0b1fc7de8c1f5cdb22adefdd1898c1c920e398926' },
  { id: 'ALY00043', file: 'aly00043-major-home-appliances-category-card.webp', sha256: '354734a5249ca22da014bd9c0bde640e36762afd793c0ac960716631c2ae221d' },
  { id: 'ALY00044', file: 'aly00044-refrigerators-freezers-subcategory-thumb.webp', sha256: 'f669b44a1593fe421360a9fa9ebccd2c137bcc97503f1902e67d9ade78ccba6c' },
  { id: 'ALY00045', file: 'aly00045-cooking-ranges-built-in-ovens-subcategory-thumb.webp', sha256: 'cf1f4230b7633951e4dff91cb283b40f9065fbb5f033ebec7b028a7b68024077' },
  { id: 'ALY00046', file: 'aly00046-dishwashers-kitchen-fixtures-subcategory-thumb.webp', sha256: '17302a8fe066aa79f081ebaefc86231ddd3b9898892797b0669c9fc57a62fc0a' },
  { id: 'ALY00047', file: 'aly00047-laundry-fabric-care-category-card.webp', sha256: '31a9ea363e066215911eb0ef0e1593eed4d2ea4cb885e931be34252e81a32acc' },
  { id: 'ALY00048', file: 'aly00048-washing-machines-washer-dryers-subcategory-thumb.webp', sha256: '1969b878952eca66d2c82d307102b0911ea875957a8e6796fd28707616263d43' },
  { id: 'ALY00049', file: 'aly00049-clothes-dryers-subcategory-thumb.webp', sha256: '0d42d52d42cfeccce5dd1b695d6b875efc66ac5560007d9d11a2725b710359f9' },
  { id: 'ALY00050', file: 'aly00050-irons-garment-steamers-subcategory-thumb.webp', sha256: '312927bddbac4eef6f80eef546edf68ec4fbb96d63b7e977fbed4fc6a4e1dc7d' },
  { id: 'ALY00051', file: 'aly00051-air-climate-category-card.webp', sha256: '86adb08d716fe2ca34783e7b393c3943119772665abc3b2877278080b11555f4' },
  { id: 'ALY00052', file: 'aly00052-air-conditioners-subcategory-thumb.webp', sha256: 'a60cf0f9116c1922846f9a1ac32c8e82f880859a76b94fe5910ec02c99a5821e' },
  { id: 'ALY00053', file: 'aly00053-fans-air-coolers-subcategory-thumb.webp', sha256: '370e5ea5304d612dd3edc47b3777db36a9def391a7c477bd190712762a7aed84' },
  { id: 'ALY00054', file: 'aly00054-heating-room-climate-subcategory-thumb.webp', sha256: '6386dbc6d0bab94ea15d8cbfd78e9ef2292ac1ac538addb3418011a9e4f22561' },
  { id: 'ALY00055', file: 'aly00055-air-purifiers-filters-subcategory-thumb.webp', sha256: '8013be41fa6d4e1232264b15320ed0d39a126d78cf29eb28ac064285e051030a' },
  { id: 'ALY00056', file: 'aly00056-floor-home-care-appliances-category-card.webp', sha256: 'f5843f3b139b201c3bb5710089cee31ae1e0fd8ad9e2bc366c1bd745b5dc2df3' },
  { id: 'ALY00057', file: 'aly00057-vacuum-cleaners-subcategory-thumb.webp', sha256: '3bae2aa6d24d37ad45477f143a6df9ff067d6cad9e4986170826d0c176c25796' },
  { id: 'ALY00058', file: 'aly00058-floor-cleaning-machines-subcategory-thumb.webp', sha256: '35c4d41b69de4e9d2c473763804fd64c5d1f86e8fb68553d3c35f5cd5f141b37' },
  { id: 'ALY00059', file: 'aly00059-small-home-care-appliances-subcategory-thumb.webp', sha256: 'fbeee82ed1cc84d5a62b758fa1860b4fbfa6f4007a9a8bd18b56ae2915040193' },
];
