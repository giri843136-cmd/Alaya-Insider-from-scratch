/**
 * Health & Wellness — the owner's reviewed category-image set (uploaded to main,
 * Unit AS-1 adoption 2026-11-19).
 *
 * 28 assets: 1 department banner, 7 category cards and
 * 20 subcategory thumbnails, all flat under public/images/categories.
 * The wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface HealthReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const HEALTH_REVIEW_ART: HealthReviewArt[] = [
  { id: 'ALY00137', file: 'aly00137-health-wellness-department-banner.webp', sha256: '5b0ceba54af349afd0c2488329cf678e906937a666ee0d2a708e60ae5e832924' },
  { id: 'ALY00138', file: 'aly00138-supplements-everyday-nutrition-category-card.webp', sha256: '41ea690a22778efc8861fae5c18926b2ce940decc50777340c660626f0e35875' },
  { id: 'ALY00139', file: 'aly00139-vitamins-minerals-subcategory-thumb.webp', sha256: '101899c8ebe802f547ac69a583c752731921fbc7d8e2441520e670452b77a866' },
  { id: 'ALY00140', file: 'aly00140-herbal-specialty-supplements-subcategory-thumb.webp', sha256: '6d13723c0b4390ecf657b05ef0bc6b20a5af69b01fabf0be38c6ed06e800927f' },
  { id: 'ALY00141', file: 'aly00141-protein-active-nutrition-subcategory-thumb.webp', sha256: 'e133f4509e3f2a489c8e0f13725b900b1b2daa554e1823d847c796d4955587a6' },
  { id: 'ALY00142', file: 'aly00142-sleep-calm-rest-category-card.webp', sha256: '6ae90fdfaf850275aca603e5a9ee6d6ac44cc45c19956fe66aa53f443c2df506' },
  { id: 'ALY00143', file: 'aly00143-sleep-masks-earplugs-subcategory-thumb.webp', sha256: '7a4b7389bf32842c019b0625573e643f42cf5eb2264f7f419e851fa3cd0b3663' },
  { id: 'ALY00144', file: 'aly00144-relaxation-mindful-breathing-subcategory-thumb.webp', sha256: 'f46c31f68df4a529cc0b0f57a3c1d4514dfdd3c19f13e7c61d0f550fb7ccbc5d' },
  { id: 'ALY00145', file: 'aly00145-white-noise-bedside-comfort-subcategory-thumb.webp', sha256: '55510a1aef79513e852aba32a4f47dfaab8e5e1f041db546697ab92b5f2dc6fa' },
  { id: 'ALY00146', file: 'aly00146-movement-recovery-support-category-card.webp', sha256: '1a48ae4bfb2790bf7383fe63ada6a1fd91f4e29f7ab346e95efc63d80ce43060' },
  { id: 'ALY00147', file: 'aly00147-massage-recovery-tools-subcategory-thumb.webp', sha256: '48b7fe133cdca5931b17702804839e39c182d92e56d587bba867a5831245799b' },
  { id: 'ALY00148', file: 'aly00148-posture-mobility-supports-subcategory-thumb.webp', sha256: '58741de6d0f77116979f41f5e73743acdd4e4c1b00853d9bbff8405dc9db0724' },
  { id: 'ALY00149', file: 'aly00149-hot-cold-comfort-subcategory-thumb.webp', sha256: '7ab87c4ad180e894d6fdd88a0fcc92b67be4479994f95a453b306a13f558c356' },
  { id: 'ALY00150', file: 'aly00150-health-monitoring-home-devices-category-card.webp', sha256: '3c076524e8a9a4a4c020707e119c907a68dbf23227f36a078e749e53798d6358' },
  { id: 'ALY00151', file: 'aly00151-blood-pressure-pulse-monitors-subcategory-thumb.webp', sha256: '38becfbb2f09340fdad71fa950d8432f21df0a64f37061a84c4288ac2ba4ecfd' },
  { id: 'ALY00152', file: 'aly00152-thermometers-test-devices-subcategory-thumb.webp', sha256: 'b2d122d1ac9bbaaefb3a674bb4f6dfa42d99428a48bde2e7a4ef1c10cc7cd763' },
  { id: 'ALY00153', file: 'aly00153-glucose-daily-monitoring-subcategory-thumb.webp', sha256: '407a35d7f07941f03fbf02374591fd32cab01f5260f2e9f3a82f9a936aa76619' },
  { id: 'ALY00154', file: 'aly00154-first-aid-home-care-category-card.webp', sha256: '24bd7d738276a6d344200001525d73694976d8578f1d2457acf64420584b26cc' },
  { id: 'ALY00155', file: 'aly00155-first-aid-kits-wound-care-subcategory-thumb.webp', sha256: '9160f8a1afb5a9bea5480a530e2e0b6b85866ca5497f2535539fc0ae3e1a1be5' },
  { id: 'ALY00156', file: 'aly00156-braces-everyday-supports-subcategory-thumb.webp', sha256: 'bda580d149b6c090815e63a30ced1c773bc0825b0d2ae141cbea59537b38cc22' },
  { id: 'ALY00157', file: 'aly00157-caregiving-daily-living-aids-subcategory-thumb.webp', sha256: '303ec5fda8c62d660a5b3e5d3e10fdb95af0659bfe5abaab23081fb3d0291af3' },
  { id: 'ALY00158', file: 'aly00158-personal-family-wellness-category-card.webp', sha256: 'c0192e9d4c4d4a9e4156ed141a3a06d58591f5b72fb532f942f17d1344d37d24' },
  { id: 'ALY00159', file: 'aly00159-feminine-menstrual-care-subcategory-thumb.webp', sha256: '05da5c4cda4e3657de15025b4802a45914d59843b9a6a3b661691ed022337084' },
  { id: 'ALY00160', file: 'aly00160-sexual-wellness-family-planning-subcategory-thumb.webp', sha256: 'cdf69afffa176bd9bb98384b277260a45350b528664894a2012128299a80a646' },
  { id: 'ALY00161', file: 'aly00161-hydration-everyday-care-subcategory-thumb.webp', sha256: '83112acb1c2e72e39a54644bf3eefc0be28ccbc9a966b7b5740a3e502e072cf5' },
  { id: 'ALY00162', file: 'aly00162-vision-hearing-comfort-category-card.webp', sha256: '370478ffb95242bcf4185fa3d84cdd1d1fe1e03c4bcebf53718c8c0015b089c2' },
  { id: 'ALY00163', file: 'aly00163-eye-comfort-reading-aids-subcategory-thumb.webp', sha256: 'cde9733a57883f7264bf177c97ea5d8ba1af6299d5fc0f29bf1ebb562085e62b' },
  { id: 'ALY00164', file: 'aly00164-hearing-protection-accessories-subcategory-thumb.webp', sha256: '47f3c180fb1a96e71ea8820cf46786c811c599e57a9a526202ffdac300a30b30' },
];
