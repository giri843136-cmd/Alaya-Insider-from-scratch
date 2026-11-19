/**
 * Automotive & Mobility — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
 *
 * 29 assets: 1 department banner, 7 category cards and
 * 21 subcategory thumbnails, all flat under public/images/categories.
 * The 7 wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface AutomotiveReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const AUTOMOTIVE_REVIEW_ART: AutomotiveReviewArt[] = [
  { id: 'ALY00256', file: 'aly00256-automotive-mobility-department-banner.webp', sha256: '5361010b443413a6f7255ff4854c24a70b5690f4e78b4050fb589696940a5d15' },
  { id: 'ALY00257', file: 'aly00257-car-accessories-comfort-category-card.webp', sha256: '06aeecf37bc99f7f3bb2a50606d14e07023ea5fa5f0fae6518b5b603fffdc58c' },
  { id: 'ALY00258', file: 'aly00258-interior-storage-seat-comfort-subcategory-thumb.webp', sha256: '354bb411399e8ed737a31e276d37572834172fa3320002eccd59ff98143b924b' },
  { id: 'ALY00259', file: 'aly00259-exterior-accessories-covers-subcategory-thumb.webp', sha256: '01a621ee965a486577f86968478f9120e795f69dcf8b7ddb94363364e05a433d' },
  { id: 'ALY00260', file: 'aly00260-floor-mats-cargo-protection-subcategory-thumb.webp', sha256: '961c135f1ebd22e566755b9eb28a81bafaeca8917cd4210c63da2198557d4af8' },
  { id: 'ALY00261', file: 'aly00261-parts-vehicle-upkeep-category-card.webp', sha256: '043fcd96a1934553202303cf959666c4f3d20a52d8ddea4c64654aabff0d83ef' },
  { id: 'ALY00262', file: 'aly00262-filters-wipers-lighting-parts-subcategory-thumb.webp', sha256: 'fdcc9599434cfd5c51d361fa69f1a023027432952b081373f59a2ea561ac3009' },
  { id: 'ALY00263', file: 'aly00263-tires-tyre-care-wheel-accessories-subcategory-thumb.webp', sha256: '012993c3cb63784100b387beb7b63df0ffa1338e28315661640426a906b53eb3' },
  { id: 'ALY00264', file: 'aly00264-batteries-emergency-power-subcategory-thumb.webp', sha256: '70d5d75164f2c308924b7449a6f16c479b2b5eecc0db7ea94e04342564290ff0' },
  { id: 'ALY00265', file: 'aly00265-car-care-detailing-category-card.webp', sha256: 'c04afb2520d74b92e553efb1fadbef1d6b1ceb34bc1f46e55709b86e0d39f7ca' },
  { id: 'ALY00266', file: 'aly00266-wash-surface-care-subcategory-thumb.webp', sha256: '7466cca12ce091d61c5eba7261a287176e6bc8820b59b923012faff9827bde3a' },
  { id: 'ALY00267', file: 'aly00267-polish-wax-interior-care-subcategory-thumb.webp', sha256: '917e4e6f2bdd89454e6a00aee4b12da63b97114c070da6f49c2fec5648ad6260' },
  { id: 'ALY00268', file: 'aly00268-fluids-maintenance-supplies-subcategory-thumb.webp', sha256: '71f24446aed0354f3f166ea05534b7a31fa54774c6b86a68481486ebb59edb5f' },
  { id: 'ALY00269', file: 'aly00269-in-car-tech-navigation-category-card.webp', sha256: 'dabf79d357473d0a8121057b85a53b187e96986152c5815620eb507b05485f22' },
  { id: 'ALY00270', file: 'aly00270-car-audio-connectivity-subcategory-thumb.webp', sha256: '89b03886daec6b038dd104cbaae6439fdead7b51139c329feea0a71c2fc722f1' },
  { id: 'ALY00271', file: 'aly00271-dash-cameras-parking-aids-subcategory-thumb.webp', sha256: 'e86b26a9eaf2f6f4333033a6a8be2ac05615a0a61ae2cb3e4d38da8b4b83dff3' },
  { id: 'ALY00272', file: 'aly00272-gps-roadside-electronics-subcategory-thumb.webp', sha256: 'c82e8efcb75506f2d3230c0e1c4521de028105a5ddd6b16bba7e7f2faadd0d0c' },
  { id: 'ALY00273', file: 'aly00273-two-wheeler-rider-essentials-category-card.webp', sha256: '2080e1c9ad36ff40cd63ac7ff2c1a593ffad7fc0a41bb09c1e0f77ad2e379e3b' },
  { id: 'ALY00274', file: 'aly00274-motorcycle-scooter-accessories-subcategory-thumb.webp', sha256: 'f3c0df4fa87fe6d61ec23a6a05a65283619e79f740f368227e698fc9bb2d658b' },
  { id: 'ALY00275', file: 'aly00275-helmets-protective-clothing-subcategory-thumb.webp', sha256: 'd6c6675c2b5e1f88bb67e7eb842ff207162fc794185b1cf158bd21b350ad7361' },
  { id: 'ALY00276', file: 'aly00276-two-wheeler-care-parts-subcategory-thumb.webp', sha256: 'fd9d396d1c1d59b411cc9f6c8b4763cb86be06b00818f72a97a012beb6c232cf' },
  { id: 'ALY00277', file: 'aly00277-ev-personal-mobility-category-card.webp', sha256: '2f95350ddaab4da8ad75551459ca2522a27630b2a27914a56d472e82ce340436' },
  { id: 'ALY00278', file: 'aly00278-ev-charging-cables-adapters-subcategory-thumb.webp', sha256: 'cccec19d84802c1c89d7d72f9d33e111b97c0ba34d2e673c1db166c2a2d3c8d0' },
  { id: 'ALY00279', file: 'aly00279-e-bike-scooter-accessories-subcategory-thumb.webp', sha256: '6cee65a066905249d3d5aba02129a3c5864e8ec371b0518c05c072d0988f3f23' },
  { id: 'ALY00280', file: 'aly00280-mobility-safety-visibility-subcategory-thumb.webp', sha256: '41655f09232a77dc4f2de399317fcd110624b61808427c1be894c39266f733ff' },
  { id: 'ALY00281', file: 'aly00281-road-trips-garage-basics-category-card.webp', sha256: '3ca03a5faabe56d92950c1d2d18bb7ad44cee5bf48303656055b7b327c56b17c' },
  { id: 'ALY00282', file: 'aly00282-travel-towing-cargo-gear-subcategory-thumb.webp', sha256: '7def260adb23a8fd44b3ff08092ad3dace12d132d9abf36cd1784254f9b3c2c8' },
  { id: 'ALY00283', file: 'aly00283-garage-tools-vehicle-storage-subcategory-thumb.webp', sha256: 'e9a8ed9f5f87dc7f432cf0f21800133bcf76fc17fc1dcb2d8750e9f8013f6051' },
  { id: 'ALY00284', file: 'aly00284-roadside-emergency-kits-subcategory-thumb.webp', sha256: '4a3c00784214b91fc20028f712ec95e4f44972edff668ed964b88336cb80657c' },
];
