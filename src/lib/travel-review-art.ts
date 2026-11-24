/**
 * Luggage & Travel — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
 *
 * 25 assets: 1 department banner, 6 category cards and
 * 18 subcategory thumbnails, all flat under public/images/categories.
 * The 6 wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface TravelReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const TRAVEL_REVIEW_ART: TravelReviewArt[] = [
  { id: 'ALY00375', file: 'aly00375-travel-department-banner.webp', sha256: 'd508ebed4fa3bab295373d95d76373552119ad52309f1f7fe8b1d71e0f7b7c49' },
  { id: 'ALY00376', file: 'aly00376-luggage-suitcases-category-card.webp', sha256: 'de14396489a40b576a4853e0617e60863cf75c31a33e3e893c8b32447aae30ea' },
  { id: 'ALY00377', file: 'aly00377-checked-luggage-suitcase-sets-subcategory-thumb.webp', sha256: 'c148d5325b248e06b555d726c3640cf4ad025affefbf8e25c0bfeda3ef8ca9fd' },
  { id: 'ALY00378', file: 'aly00378-carry-on-personal-item-bags-subcategory-thumb.webp', sha256: '4d88128def3037d09781aad47ae1c863fb013cdfca4fafef70c8cec6ce356091' },
  { id: 'ALY00379', file: 'aly00379-luggage-covers-tags-locks-subcategory-thumb.webp', sha256: '05ef9814ac1c0d1b432ac2b4e1bb4fbe5a342950f4b8554518503f06b53221ec' },
  { id: 'ALY00380', file: 'aly00380-travel-bags-backpacks-category-card.webp', sha256: '10f17ccd9d530ee41581e0d3ceab9da0b243599ad7d32d39c77fe707ca7c0255' },
  { id: 'ALY00381', file: 'aly00381-travel-backpacks-daypacks-subcategory-thumb.webp', sha256: 'b46e5f1978deffb4936e6743caf3abc104cb8b34e00a71a99bf72c5bc0d4ff62' },
  { id: 'ALY00382', file: 'aly00382-duffel-weekender-bags-subcategory-thumb.webp', sha256: '0e90462a3f73b1524ee9f82aba3b0db0e9ec091fba224f03e4db7934254b511b' },
  { id: 'ALY00383', file: 'aly00383-work-laptop-travel-bags-subcategory-thumb.webp', sha256: '1d34ab2bee2015721a98bdb8dd944db8f9843fce33fb28704a8888d80920bcc9' },
  { id: 'ALY00384', file: 'aly00384-packing-organisation-category-card.webp', sha256: 'e67174d5b13ccff022bd6c22f3d890c4ae534ed6884b9969e1fd5bdf73f3798a' },
  { id: 'ALY00385', file: 'aly00385-packing-cubes-compression-bags-subcategory-thumb.webp', sha256: 'f522c8bfda239c19bd4d2c8891bcfeb6df4b09b880bb4d993ac63a8615900c1c' },
  { id: 'ALY00386', file: 'aly00386-toiletry-cosmetic-travel-cases-subcategory-thumb.webp', sha256: 'ac135dcdb1cdbf363b8077cb213ab602e15004d50991f17d7dd70d43cc45ad81' },
  { id: 'ALY00387', file: 'aly00387-luggage-organisers-garment-care-subcategory-thumb.webp', sha256: '1ea43c29c2d8e46cb4d16ecc47bf657ac47b299b630b332b7a92b41795998815' },
  { id: 'ALY00388', file: 'aly00388-travel-accessories-comfort-category-card.webp', sha256: 'a61659fe758e09a806e27cb72538a251a1cfb15255f29641d09dc26717873e74' },
  { id: 'ALY00389', file: 'aly00389-travel-pillows-sleep-comfort-subcategory-thumb.webp', sha256: 'c7b1f32ae118e2fca25f9e48fae4c62d1b37d0788ef3ee1d170af0ceaf879268' },
  { id: 'ALY00390', file: 'aly00390-travel-wallets-document-holders-subcategory-thumb.webp', sha256: 'dc7ef3e9a1d39d1c94e8c6bb34a37fdbdfad72e22c562f4b903dd6775ba2b84a' },
  { id: 'ALY00391', file: 'aly00391-umbrellas-weather-essentials-subcategory-thumb.webp', sha256: 'e6a3aa56fcd577d8beff172dac372f682f9d811ce88044e7d12cefc45c9a2038' },
  { id: 'ALY00392', file: 'aly00392-travel-tech-security-category-card.webp', sha256: '95a4c8130afdf8d714e253bd9184f23728127b275719aee2d7463953260e73ac' },
  { id: 'ALY00393', file: 'aly00393-adapters-chargers-power-banks-subcategory-thumb.webp', sha256: 'ddc25325f2b2d196df0e7fbf718e21a79979d53433f55abbce9377ac49100d33' },
  { id: 'ALY00394', file: 'aly00394-trackers-travel-locks-subcategory-thumb.webp', sha256: '9953ba97a9d285141eebe6258059cb3aad04e4ab989d91f37d02c2f163089c79' },
  { id: 'ALY00395', file: 'aly00395-travel-audio-connectivity-subcategory-thumb.webp', sha256: '3451965f058304d0aa1c86fc561f436b0e7b71661148ad5c5496c8c6e2ef71d0' },
  { id: 'ALY00396', file: 'aly00396-weekend-work-trips-category-card.webp', sha256: '0cfe870698faac3f2402b2f231f378d58a5924344467f18522526539afe00105' },
  { id: 'ALY00397', file: 'aly00397-weekend-getaway-kits-subcategory-thumb.webp', sha256: '305d0f4de64e6f08ec3173f4bf6d925899b5d4a15524a73ba49c099189266e4d' },
  { id: 'ALY00398', file: 'aly00398-business-travel-essentials-subcategory-thumb.webp', sha256: 'e4eb1cc44b3481c4f6328c71b7da1a46bb38be2afa08034ce326b5eccf092635' },
  { id: 'ALY00399', file: 'aly00399-family-long-haul-travel-subcategory-thumb.webp', sha256: '6096a2cffd8c56b7bb75f92bc5ee73ae1b9f65b834d348e03db33a8704b0bc8a' },
];
