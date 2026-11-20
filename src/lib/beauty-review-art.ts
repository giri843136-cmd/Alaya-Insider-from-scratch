/**
 * Beauty & Personal Care — the owner's reviewed category-image set (uploaded to main,
 * Unit AS-1 adoption 2026-11-19).
 *
 * 35 assets: 1 department banner, 7 category cards and
 * 27 subcategory thumbnails, all flat under public/images/categories.
 * The wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface BeautyReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const BEAUTY_REVIEW_ART: BeautyReviewArt[] = [
  // 2026-11-19: the owner's re-delivered banner (1920x1080 webp, 120 KB) replaces
  // the 2.96 MB PNG of the same artwork — same picture, 25x lighter.
  { id: 'ALY00102', file: 'aly00102-beauty-department-banner.webp', sha256: '35289d4a1d364aaeca22754ab4f1d8fe164a356231d9ee76c59a4c66eda6f384' },
  { id: 'ALY00103', file: 'aly00103-skincare-category-card.webp', sha256: '6e4141430a9f4d52f9f6dc7dd3be98b147123dcd57a84f4dde09b0d9f207e906' },
  { id: 'ALY00104', file: 'aly00104-cleansers-makeup-removal-subcategory-thumb.webp', sha256: '907500a2ed8e590e07ef15726617150694a6b7a96dc144b3ac3f1ffc305360b8' },
  { id: 'ALY00105', file: 'aly00105-serums-targeted-treatments-subcategory-thumb.webp', sha256: '1f3bf04ad0129502f80e8f948d7e20a9430c0445e8df07d4f40218c49dea3579' },
  { id: 'ALY00106', file: 'aly00106-moisturisers-skin-comfort-subcategory-thumb.webp', sha256: 'bc0464ac5066d5ea52364cbc41973e29d597e5b134e320f645948152360f0cfd' },
  { id: 'ALY00107', file: 'aly00107-sun-care-spf-subcategory-thumb.webp', sha256: '889e2e800492988052b42d8da8df55feed2b273499c2775be08157effcdcc452' },
  { id: 'ALY00108', file: 'aly00108-masks-exfoliants-skincare-tools-subcategory-thumb.webp', sha256: '65de646fe25d1d35ef928dd1786125cd1ee47ee9240914e86302e9a0a0c2d142' },
  { id: 'ALY00109', file: 'aly00109-makeup-category-card.webp', sha256: 'a69ba9da8bcb9ab19c50ce07bb3b2a6c5d169609a813c8a2581d3c859f17e033' },
  { id: 'ALY00110', file: 'aly00110-complexion-base-makeup-subcategory-thumb.webp', sha256: '3bca404bc048671555024974fc0c16ffffbefc0454c9b95a828f8ff192eb5ff3' },
  { id: 'ALY00111', file: 'aly00111-eye-brow-makeup-subcategory-thumb.webp', sha256: '9c0c71a89bf40174b57d873d5324d2adc9f516c3f946745d85a5173f3bd4f24b' },
  { id: 'ALY00112', file: 'aly00112-lip-colour-lip-care-subcategory-thumb.webp', sha256: '3d50fbf2b3d000d15e770274fb4ca49fc68864510f9f678cdadfa548e6cdcf6b' },
  { id: 'ALY00113', file: 'aly00113-nail-colour-manicure-subcategory-thumb.webp', sha256: 'fc7003647bab31aa3d84eb6540a5515f4cdbf27717b9f4fc9af021da0ee5d3a0' },
  { id: 'ALY00114', file: 'aly00114-haircare-category-card.webp', sha256: '0b54c4558ad9014d972da29c30000ffc2537643884e0f1a80d4a4f7da19ab163' },
  { id: 'ALY00115', file: 'aly00115-shampoo-conditioner-subcategory-thumb.webp', sha256: 'f63d9549b9378bc786b67e69a9b339498f31f065f2d4502ecc83a888c0ce1c60' },
  { id: 'ALY00116', file: 'aly00116-scalp-hair-treatments-subcategory-thumb.webp', sha256: '67ea93084d970c9c7d78ac924b119ad7b661b86414a6db36c2925701a3b8fb38' },
  { id: 'ALY00117', file: 'aly00117-styling-finishing-subcategory-thumb.webp', sha256: '4158b7b86463f7defb4317ca70223ec42d251b8ddb26ebad0f240781127be936' },
  { id: 'ALY00118', file: 'aly00118-hair-styling-tools-subcategory-thumb.webp', sha256: 'e3e8680588964e09f595bdb793a7688c2a2552498677f8365cd4cd8843566d75' },
  { id: 'ALY00119', file: 'aly00119-body-care-bath-category-card.webp', sha256: 'f126b91384ce86f938dee131baa2cdae2690561a1d9eff7ff802d2ab2289deeb' },
  { id: 'ALY00120', file: 'aly00120-body-wash-cleansing-subcategory-thumb.webp', sha256: '815fd784e947cbb5a131b4e4117e2b4c1e4eb5a6986217d1eaf7de3692d656c7' },
  { id: 'ALY00121', file: 'aly00121-body-moisturisers-hand-care-subcategory-thumb.webp', sha256: 'cccd646f309c25b32beb3e5c151996970d59e451d7d2ce177bdf86669ad3dfdc' },
  { id: 'ALY00122', file: 'aly00122-deodorant-freshness-subcategory-thumb.webp', sha256: 'bbe73edcb205d007f821671a28f29b85ae345db3af727f129760eee8d4b66a0d' },
  { id: 'ALY00123', file: 'aly00123-bath-rituals-home-spa-subcategory-thumb.webp', sha256: '1f4596d3bff4d858c07cd1d1ace96e30b09a5bb24a690cb907a626a059b18a63' },
  { id: 'ALY00124', file: 'aly00124-fragrance-category-card.webp', sha256: '5ab6fca7431e343e62fea153a19e9ed7cdbe4512043b4020386cad4df41809ce' },
  { id: 'ALY00125', file: 'aly00125-perfume-eau-de-parfum-subcategory-thumb.webp', sha256: '222c9131435e612e05ebf3232c245ff8e01cd2f34b416a155d06d7fa0a91a5b7' },
  { id: 'ALY00126', file: 'aly00126-cologne-body-mist-subcategory-thumb.webp', sha256: '5fe51b649951d5c3c29e8eb18ff281d586cb4aaf8e6a972a8e670a3d7dcc7f12' },
  { id: 'ALY00127', file: 'aly00127-discovery-sets-travel-sizes-subcategory-thumb.webp', sha256: 'a5e3df1caa2d39315ab0dfa682f0c85454aa7327be0d1ebca37e6c2355450f53' },
  { id: 'ALY00128', file: 'aly00128-beauty-tools-category-card.webp', sha256: 'f90102a8952e25f5d40aabcc697af942c0a3c627bbd43969318c524239812a98' },
  { id: 'ALY00129', file: 'aly00129-makeup-brushes-applicators-subcategory-thumb.webp', sha256: 'ab42095d2cda50db7a1e143893e61ad042d4a61bb6fd1fd57f399d43aa602fad' },
  { id: 'ALY00130', file: 'aly00130-facial-skincare-devices-subcategory-thumb.webp', sha256: '36c09da9700b63b11b0996dbbe67c742fd861665d09037da2959158064348a85' },
  { id: 'ALY00131', file: 'aly00131-hair-removal-grooming-devices-subcategory-thumb.webp', sha256: 'ad6c60e118ca2cf93ff8f9abc4d5dc3f3542c23fad723595ff2e0dbc11bdc747' },
  { id: 'ALY00132', file: 'aly00132-manicure-pedicure-tools-subcategory-thumb.webp', sha256: '58ddeef9cd1735637759bbc4e9df6c26ae4a387649ac4e1bc80379d63ecdec18' },
  { id: 'ALY00133', file: 'aly00133-daily-grooming-oral-care-category-card.webp', sha256: '11de2ec4c89c7de9061771b323e0c5831ff10f604071325d8a0892f3a5907411' },
  { id: 'ALY00134', file: 'aly00134-shaving-beard-care-subcategory-thumb.webp', sha256: 'd9909e3ff94975fcf45e6b2faba7950308a45a12d7386615a149fdcd873a1a26' },
  { id: 'ALY00135', file: 'aly00135-toothbrushes-oral-care-subcategory-thumb.webp', sha256: 'f071582d3b57a3c88b6740a911543351ee7fac786773022f7eaa4b5120102810' },
  { id: 'ALY00136', file: 'aly00136-dental-essentials-subcategory-thumb.webp', sha256: 'c93fb02ef9b416357a32201ff1d8646d458fa1f6861e2dc8186cd280da388ee6' },
];
