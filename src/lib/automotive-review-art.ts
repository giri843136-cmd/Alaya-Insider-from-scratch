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
  { id: 'ALY00256', file: 'aly00256-automotive-mobility-department-banner.webp', sha256: '4ecdb35b4720e14659d3971a9c4456b1acc393d419fa3b8fca10a3b81b153649' },
  { id: 'ALY00257', file: 'aly00257-car-accessories-comfort-category-card.webp', sha256: '31316c3d519b8d9f8425042cac2dfd63fe53de63ac455cefc135fe8b04af3753' },
  { id: 'ALY00258', file: 'aly00258-interior-storage-seat-comfort-subcategory-thumb.webp', sha256: '7788e72cdcf95344dba10a579d66f83bb6503630cdaa0fbee67e64a840027502' },
  { id: 'ALY00259', file: 'aly00259-exterior-accessories-covers-subcategory-thumb.webp', sha256: '1f22b7e63f7b6c4a1f50bd959ead1ab4026b9f7b7188b398b34f9d060d410316' },
  { id: 'ALY00260', file: 'aly00260-floor-mats-cargo-protection-subcategory-thumb.webp', sha256: '230e192c4a0a9ae4a7fcd82ff7599f2918f89dd74af6750f5156dd3ed291a36f' },
  { id: 'ALY00261', file: 'aly00261-parts-vehicle-upkeep-category-card.webp', sha256: 'd5b62c001fd11088ee746b0207e30fcf6b29ef3bd0314d8d9cd706091dabeee3' },
  { id: 'ALY00262', file: 'aly00262-filters-wipers-lighting-parts-subcategory-thumb.webp', sha256: '6097235e91cd933099066516bab0df8758b66530c23a34929d9a4011b810d825' },
  { id: 'ALY00263', file: 'aly00263-tires-tyre-care-wheel-accessories-subcategory-thumb.webp', sha256: 'dbb3a070aa2f9f7b2af16ae01aeb8e71577eee08d18a38f6a50bfbef56ad3b79' },
  { id: 'ALY00264', file: 'aly00264-batteries-emergency-power-subcategory-thumb.webp', sha256: '5b7085cc92ad7d08a09c8228ff2d44abbfa84d1090b01a6afd09739198ddfccb' },
  { id: 'ALY00265', file: 'aly00265-car-care-detailing-category-card.webp', sha256: '75db6837d7d13b07e876cc5de083872add82f6df54d6f722fcf019d10e6d1b1d' },
  { id: 'ALY00266', file: 'aly00266-wash-surface-care-subcategory-thumb.webp', sha256: '86d1e46d9146fedcf7c5235d0402de8fc65437a7860d3ecefffc1cf0dd064483' },
  { id: 'ALY00267', file: 'aly00267-polish-wax-interior-care-subcategory-thumb.webp', sha256: '592490ac1c2268603cace3fb2673cc4790713d1294502601e424796d623e663a' },
  { id: 'ALY00268', file: 'aly00268-fluids-maintenance-supplies-subcategory-thumb.webp', sha256: '85b37ec485dade4d3d0b1e46cb03b707175dc7eac4a1e4afddc2fde4b2b6b046' },
  { id: 'ALY00269', file: 'aly00269-in-car-tech-navigation-category-card.webp', sha256: '78576e7e9b72ed575e67f9bf79b715dcfcb8cb3e518f28abf0b0da06e7f41c5b' },
  { id: 'ALY00270', file: 'aly00270-car-audio-connectivity-subcategory-thumb.webp', sha256: 'fd3c88998b69da29faf3f3d7df0da0e158e5953c7aac4a5e36b334ec2ed9f8be' },
  { id: 'ALY00271', file: 'aly00271-dash-cameras-parking-aids-subcategory-thumb.webp', sha256: '37459bdb50dfd19b4d023f9b34e8d7eab70d5e7f3736a16e73547e6e7918b622' },
  { id: 'ALY00272', file: 'aly00272-gps-roadside-electronics-subcategory-thumb.webp', sha256: '9f03ebb1eafa03f4b8c27bbb1e8292d4791065c7e7eb298260cb5e47d65c6c30' },
  { id: 'ALY00273', file: 'aly00273-two-wheeler-rider-essentials-category-card.webp', sha256: '82c95c2cb255f942ff2705230a77b5061b72851d44405ffc019b11fe27648491' },
  { id: 'ALY00274', file: 'aly00274-motorcycle-scooter-accessories-subcategory-thumb.webp', sha256: 'a156a17efcbc0c8158a4c96c892e1ce942f81eccb198545e082716015dee15c6' },
  { id: 'ALY00275', file: 'aly00275-helmets-protective-clothing-subcategory-thumb.webp', sha256: 'bd22ff080b38b73ccd99773d0b716f7e0ce3c28e935497ffc4c7156de64bf7fb' },
  { id: 'ALY00276', file: 'aly00276-two-wheeler-care-parts-subcategory-thumb.webp', sha256: 'c014d2a975c56267f14165b6b80e0236c965d3ecb75fe6e7f78834675551ad57' },
  { id: 'ALY00277', file: 'aly00277-ev-personal-mobility-category-card.webp', sha256: 'a5f1814cecaf86c86335fc0148f0ee02104b7acc4b46caff30678544d4e0b078' },
  { id: 'ALY00278', file: 'aly00278-ev-charging-cables-adapters-subcategory-thumb.webp', sha256: '83716e546a66d64f81151fcbde8837c38549bdb5574761ad1a74a64f02b30cf5' },
  { id: 'ALY00279', file: 'aly00279-e-bike-scooter-accessories-subcategory-thumb.webp', sha256: '93c72f275522fa18263df67a4e3b9e503e33c3e4203ca58f3bf7a245cc3741f9' },
  { id: 'ALY00280', file: 'aly00280-mobility-safety-visibility-subcategory-thumb.webp', sha256: 'b04965964a6b6da5e536bdc41123f8ad92492d0d3bf76172c0dad544ae522976' },
  { id: 'ALY00281', file: 'aly00281-road-trips-garage-basics-category-card.webp', sha256: '9fd24c26f69867f8f80144a498f3aa74722e23e19701485567e2df24780d6a77' },
  { id: 'ALY00282', file: 'aly00282-travel-towing-cargo-gear-subcategory-thumb.webp', sha256: 'd8cd94a67cc594670d885c463c067c702b3228ca4b9eb4aba234d791907628ef' },
  { id: 'ALY00283', file: 'aly00283-garage-tools-vehicle-storage-subcategory-thumb.webp', sha256: '07d70acb2a059dc1de82d3922ee240aaabbade5a15b309ae390872301efa4285' },
  { id: 'ALY00284', file: 'aly00284-roadside-emergency-kits-subcategory-thumb.webp', sha256: '142197a772e5067b8680567b681a5eb3a40b3758f5535b2a39ada7336d2cce25' },
];
