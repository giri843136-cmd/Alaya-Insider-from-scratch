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
  { id: 'ALY00375', file: 'aly00375-travel-department-banner.webp', sha256: 'ff4f1b055abda48464fc4b3f8ee4901b07f47d53d37d83648993dda4e0583225' },
  { id: 'ALY00376', file: 'aly00376-luggage-suitcases-category-card.webp', sha256: '3a9a9c2fb069c17a52936c226446595b26a021ecbf20d477ec8e56a2d411be4c' },
  { id: 'ALY00377', file: 'aly00377-checked-luggage-suitcase-sets-subcategory-thumb.webp', sha256: '2dff7e5a131979d28d23682ed0ba36e99d46cb1cf0f9d833a895b3bbcd1e428d' },
  { id: 'ALY00378', file: 'aly00378-carry-on-personal-item-bags-subcategory-thumb.webp', sha256: '9a1577d847d50324e72d61a57cada14e43611799dd68a37cca8a1722a8a2b06d' },
  { id: 'ALY00379', file: 'aly00379-luggage-covers-tags-locks-subcategory-thumb.webp', sha256: 'a4a560db2ca75e9123b8ea67029f349ddf84737e49a9e751f974c07e6e65f03c' },
  { id: 'ALY00380', file: 'aly00380-travel-bags-backpacks-category-card.webp', sha256: '9d3d693c07a63a9dbd214288ff9ca75a2d2bc5e02f93287da7b298da465ea8fd' },
  { id: 'ALY00381', file: 'aly00381-travel-backpacks-daypacks-subcategory-thumb.webp', sha256: '8c2f039f0aa421071aa04a57b31af447991dd049e8e7a46d96df14b5f1e3fdd8' },
  { id: 'ALY00382', file: 'aly00382-duffel-weekender-bags-subcategory-thumb.webp', sha256: '4dddcdc5bec2bee0754ab2cf14822b81e383dfba41bbe5d5a50b83d6c02b815c' },
  { id: 'ALY00383', file: 'aly00383-work-laptop-travel-bags-subcategory-thumb.webp', sha256: '53c77c8de89d3f8cb3ac354165d542df24593afa997ffb1c998526d2b1fddbc8' },
  { id: 'ALY00384', file: 'aly00384-packing-organisation-category-card.webp', sha256: '36049732a0cdfb4be33112c193498e4d4f2fcee22f06c83223537b8b376aeb59' },
  { id: 'ALY00385', file: 'aly00385-packing-cubes-compression-bags-subcategory-thumb.webp', sha256: '727d2f6f0c2291b7aecf17ce5291c628f811180c0f0f483d8412dcc635891474' },
  { id: 'ALY00386', file: 'aly00386-toiletry-cosmetic-travel-cases-subcategory-thumb.webp', sha256: '66b54ca3d0c73615fc3de43763f4b104d1b804c960613b2dcd8a1876322771bc' },
  { id: 'ALY00387', file: 'aly00387-luggage-organisers-garment-care-subcategory-thumb.webp', sha256: '4bd81db25ffbd80bd949820309e6db8e1bda8cb83322bc726da472fc2dd2fa15' },
  { id: 'ALY00388', file: 'aly00388-travel-accessories-comfort-category-card.webp', sha256: '3ddef35c80f649269c70e21484a03b63a3c97468d40abb01cda287fcc1dd06e3' },
  { id: 'ALY00389', file: 'aly00389-travel-pillows-sleep-comfort-subcategory-thumb.webp', sha256: '505540ce31d25509598ace8bbca4eb2401bad64407ef6b7aa396fd68bcac88cf' },
  { id: 'ALY00390', file: 'aly00390-travel-wallets-document-holders-subcategory-thumb.webp', sha256: '9c3e91afb7668f8d5d11e19f7fae52ca6c3080a8650e47ab846895951bb77049' },
  { id: 'ALY00391', file: 'aly00391-umbrellas-weather-essentials-subcategory-thumb.webp', sha256: 'debf33fde47d5d2b2fb09982b10080e6fcde0aa86cbdd2f054334ef9063d632d' },
  { id: 'ALY00392', file: 'aly00392-travel-tech-security-category-card.webp', sha256: '341b571bad778d07deaaefef6e6794615c81012c1410791691cc249f21b74717' },
  { id: 'ALY00393', file: 'aly00393-adapters-chargers-power-banks-subcategory-thumb.webp', sha256: 'c1b5fa9e2c349e2d269e2719b493350018d243f3624d6d6c8aa1d20902b9eca8' },
  { id: 'ALY00394', file: 'aly00394-trackers-travel-locks-subcategory-thumb.webp', sha256: 'b861770669ac7d4c0be4cd947475a64ec82d9108d338930330d439c355c5aa5b' },
  { id: 'ALY00395', file: 'aly00395-travel-audio-connectivity-subcategory-thumb.webp', sha256: '6ca7627bdc42ca2dde3bbe8d492f9e9d0c7c1c9b7e40eeb62f087d80d797f574' },
  { id: 'ALY00396', file: 'aly00396-weekend-work-trips-category-card.webp', sha256: '909574c35b5b74d31c9e9d0bb7871538c1e34945a76ad5a81ff548a0f846062b' },
  { id: 'ALY00397', file: 'aly00397-weekend-getaway-kits-subcategory-thumb.webp', sha256: 'cadd8d3f0839399ebf8a025be96d4422b9a5c51c4fc2166fd5e9be9d7336fd7b' },
  { id: 'ALY00398', file: 'aly00398-business-travel-essentials-subcategory-thumb.webp', sha256: 'ec0ea534b68ecaea6864b52b7fe3872b56bfaf027bfe66d6651afa0c65ad161e' },
  { id: 'ALY00399', file: 'aly00399-family-long-haul-travel-subcategory-thumb.webp', sha256: '4df8da24ae66c1865ba48fc097a1cb76b1c6c258568a913f00ef71d1c091d33b' },
];
