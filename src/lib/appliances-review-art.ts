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
  { id: 'ALY00037', file: 'aly00037-home-appliances-department-banner.webp', sha256: '4672fbbe5911e069cff3a173ffabe5e41dfd00d2487bc5f791658a18c9720d6f' },
  { id: 'ALY00038', file: 'aly00038-kitchen-appliances-category-card.webp', sha256: '5bd1d3f7b2a16aeff7bd944a5737fb8c52b706fbec2053617f1dc2b02cc63769' },
  { id: 'ALY00039', file: 'aly00039-food-preparation-appliances-subcategory-thumb.webp', sha256: '8a9b3b29d3a65bbbc00d61e664d81fa8367d925d7ac17a8d57184487e081e4c5' },
  { id: 'ALY00040', file: 'aly00040-countertop-cooking-subcategory-thumb.webp', sha256: 'ae0734de68ed11f66fb0be551b693bcde3fd104036974e91f53c0614613a2e88' },
  { id: 'ALY00041', file: 'aly00041-coffee-tea-beverage-makers-subcategory-thumb.webp', sha256: '09ec4148537585b21fa5a9f9cecdabe545042842f40a0c57268c4cb97bb04022' },
  { id: 'ALY00042', file: 'aly00042-water-purifiers-dispensers-subcategory-thumb.webp', sha256: 'bf04ccf824ed18095aeb0f7cdf8228b3b198a4b0e408ae00671c32a087d8ca5c' },
  { id: 'ALY00043', file: 'aly00043-major-home-appliances-category-card.webp', sha256: 'c408b6ebe7ae639a6970340ba99dfe1d217c2ab778510eee3bcdcc4e2d6266a5' },
  { id: 'ALY00044', file: 'aly00044-refrigerators-freezers-subcategory-thumb.webp', sha256: '59b5ab3af28b4cecea8e6e26a92654249552ec1dfd8767add1c5b02c81971e0a' },
  { id: 'ALY00045', file: 'aly00045-cooking-ranges-built-in-ovens-subcategory-thumb.webp', sha256: '0c569aae077c84dc498adb9791f53d7df5200ae48795f0b4c3ad1210d5a256e6' },
  { id: 'ALY00046', file: 'aly00046-dishwashers-kitchen-fixtures-subcategory-thumb.webp', sha256: 'da6a3597e9548320f4d854b2f7ec2d89b5eefa324265115e08af3358c2e83150' },
  { id: 'ALY00047', file: 'aly00047-laundry-fabric-care-category-card.webp', sha256: '22c46781c532daa79ccc487ef8fc978023a13d3f942bd6fa49312d7416eafb60' },
  { id: 'ALY00048', file: 'aly00048-washing-machines-washer-dryers-subcategory-thumb.webp', sha256: '8769cb5c26144bef87ed417c7ebf88bf507b69f0396cf8f174d9bd6063655f97' },
  { id: 'ALY00049', file: 'aly00049-clothes-dryers-subcategory-thumb.webp', sha256: '978abf498b6cba60b2af2676055ae9453179103e795aa6d727e3e1f54d027665' },
  { id: 'ALY00050', file: 'aly00050-irons-garment-steamers-subcategory-thumb.webp', sha256: '1cbda0973e6d5ca1f6514dec86b5fa1e9f5d24816d4c4ac6cc18f2e6e91cd274' },
  { id: 'ALY00051', file: 'aly00051-air-climate-category-card.webp', sha256: '5692326e9764c6bc792a91a81135ce3b3d635c1c0debb74c80e204d49a37b9b9' },
  { id: 'ALY00052', file: 'aly00052-air-conditioners-subcategory-thumb.webp', sha256: '5c42e79ff6c75eb2e34357bdc3bb6f7d634a6d7371ffc971ad7a6e1b9de039b9' },
  { id: 'ALY00053', file: 'aly00053-fans-air-coolers-subcategory-thumb.webp', sha256: '30ae07cc012d1829e925e610468fa2358a65c76b020ef187363fd24f68c16859' },
  { id: 'ALY00054', file: 'aly00054-heating-room-climate-subcategory-thumb.webp', sha256: '4a6d0f59d34494e22d4e3d9ca6ef035e3b11a40c37b4598ed212b0342d4135c2' },
  { id: 'ALY00055', file: 'aly00055-air-purifiers-filters-subcategory-thumb.webp', sha256: 'f1defc2a3a5f343a87e5adb9f94fccba2ae37b558201fcf0075addc1d0ff8628' },
  { id: 'ALY00056', file: 'aly00056-floor-home-care-appliances-category-card.webp', sha256: '21b390b90585d87e3d07824e3f481035413aa7aea5e45409f258b9514f05d9e4' },
  { id: 'ALY00057', file: 'aly00057-vacuum-cleaners-subcategory-thumb.webp', sha256: 'f4aa7d4ae9d6a1f3fde2ae24fdb2116d40c49d6ccadac37c1f6f693f30ee528e' },
  { id: 'ALY00058', file: 'aly00058-floor-cleaning-machines-subcategory-thumb.webp', sha256: '4aae15cc3089f3b9c954e651f45017516e78fa5da7a066788377df52cd770bf3' },
  { id: 'ALY00059', file: 'aly00059-small-home-care-appliances-subcategory-thumb.webp', sha256: 'ea206be3aa21f6cdde04359d43eb016c1c975211ee7ac8f238e98d91e01e7647' },
];
