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
  { id: 'ALY00137', file: 'aly00137-health-wellness-department-banner.webp', sha256: '5f2d50da7ec34aa3527be106ae8e845faf11eb19cf49352d33e12d49c452c43a' },
  { id: 'ALY00138', file: 'aly00138-supplements-everyday-nutrition-category-card.webp', sha256: '7019e348fcce4fc5472a0a5a7b3e471a9d51fd04d69bd59eb8aec069888e0134' },
  { id: 'ALY00139', file: 'aly00139-vitamins-minerals-subcategory-thumb.webp', sha256: '8cf10fb51ce7afe32c3d6b88003e90bb875153e7844266a81d7c9b2040001320' },
  { id: 'ALY00140', file: 'aly00140-herbal-specialty-supplements-subcategory-thumb.webp', sha256: 'a7dd4aea3b0102884d37c0592d9fcfc603d16328f1c899a8e5d04c24d61bb01c' },
  { id: 'ALY00141', file: 'aly00141-protein-active-nutrition-subcategory-thumb.webp', sha256: 'bfe1ec63f9c1edd505334dbbfee782b6ddf8100cad98dd458faad2026d0a58d8' },
  { id: 'ALY00142', file: 'aly00142-sleep-calm-rest-category-card.webp', sha256: '52523fbe9d5b5ebb9914f5fe5a3d635464abb50e227c413c37089209afd189b4' },
  { id: 'ALY00143', file: 'aly00143-sleep-masks-earplugs-subcategory-thumb.webp', sha256: 'bad9738ae2c2d9840b0dc4028d5d36237d08846ca6f0c73cc4935e4a5cd61db1' },
  { id: 'ALY00144', file: 'aly00144-relaxation-mindful-breathing-subcategory-thumb.webp', sha256: '8304a5881340c1c4356f09c8943cd4228a138b4acb37256e141eb4ceed6d0b3a' },
  { id: 'ALY00145', file: 'aly00145-white-noise-bedside-comfort-subcategory-thumb.webp', sha256: 'f5f3b52b2ea1eeea3ee40726c4fafe809f653fe71a572b704de484a3e024e427' },
  { id: 'ALY00146', file: 'aly00146-movement-recovery-support-category-card.webp', sha256: '763d6a3bf09a21629d4413e8ae8ed5640f9b5cfb0922408210b0502019acf5b6' },
  { id: 'ALY00147', file: 'aly00147-massage-recovery-tools-subcategory-thumb.webp', sha256: 'b03fd626c8332234e2065870f67f6b6146d4f55a2e621f78e84d597d2a56661e' },
  { id: 'ALY00148', file: 'aly00148-posture-mobility-supports-subcategory-thumb.webp', sha256: '99a0f8d1954285cf6368e3c0f0276c81ae48c93fbe2e22ee325d10c9c242457d' },
  { id: 'ALY00149', file: 'aly00149-hot-cold-comfort-subcategory-thumb.webp', sha256: 'a66585ece62357b16b9c553e74d306c292920bf9c32b51c4f3a9278cd4ce32d7' },
  { id: 'ALY00150', file: 'aly00150-health-monitoring-home-devices-category-card.webp', sha256: 'f4707615b8b0bed5c4fb4efc2cbf97ac2637f8d2b20b6e908b147e06cb9e82b4' },
  { id: 'ALY00151', file: 'aly00151-blood-pressure-pulse-monitors-subcategory-thumb.webp', sha256: '47af2b385ef5e2e6f15c0b97e44965b173374de6751f984db6bd75bf337135b9' },
  { id: 'ALY00152', file: 'aly00152-thermometers-test-devices-subcategory-thumb.webp', sha256: 'f836a3bb2edf5a4545253e1287d5dabbcedb6869493b19572d29195d42967944' },
  { id: 'ALY00153', file: 'aly00153-glucose-daily-monitoring-subcategory-thumb.webp', sha256: 'ec93b1aaf15d5075bc2a977573d9602a9c67e97c70c8c7a32916c03e72b4fdc7' },
  { id: 'ALY00154', file: 'aly00154-first-aid-home-care-category-card.webp', sha256: 'b3812d4904da056b60746c558f22b9c69ea47d8d56f1c651440cfd87e81aab2d' },
  { id: 'ALY00155', file: 'aly00155-first-aid-kits-wound-care-subcategory-thumb.webp', sha256: 'cdb1d973a6c66ede304274463f50bc4e15d07e0d3d803405c618f602f1e69616' },
  { id: 'ALY00156', file: 'aly00156-braces-everyday-supports-subcategory-thumb.webp', sha256: '44aa7bdb03767c8988aa221ecc09c457351c0371ed985665d4b1094b1471eb0c' },
  { id: 'ALY00157', file: 'aly00157-caregiving-daily-living-aids-subcategory-thumb.webp', sha256: '3da54ddd1308733028793a3b3fe259922413f2fea5537d80eeaba5b2ad01a330' },
  { id: 'ALY00158', file: 'aly00158-personal-family-wellness-category-card.webp', sha256: '38954ba2f47b3208dfa9a7ba47de99ed97008cae8fa408f7fb4934808254ff67' },
  { id: 'ALY00159', file: 'aly00159-feminine-menstrual-care-subcategory-thumb.webp', sha256: 'c329904f2a9baa74ba498c9abfaa334b2e91f8c6d84ec99e677bce7c5e2221e5' },
  { id: 'ALY00160', file: 'aly00160-sexual-wellness-family-planning-subcategory-thumb.webp', sha256: '72dd494d61cda3690f688e159def207403b2b4f0739b7a6ea02317afba8ef1fc' },
  { id: 'ALY00161', file: 'aly00161-hydration-everyday-care-subcategory-thumb.webp', sha256: 'd3b04cfba85d2d6dd80a0875215bc66ea6bd3412213eda93691572462f6a0fd7' },
  { id: 'ALY00162', file: 'aly00162-vision-hearing-comfort-category-card.webp', sha256: '9d599544a3e157cb7f6c6f7ce92e47960fefd77f0acf61f64b3858e1c8ea752b' },
  { id: 'ALY00163', file: 'aly00163-eye-comfort-reading-aids-subcategory-thumb.webp', sha256: 'eb2fc55bfdc75e67ca9426a19b98dcdd6e8e7cba1c5261af77da884bc32183e7' },
  { id: 'ALY00164', file: 'aly00164-hearing-protection-accessories-subcategory-thumb.webp', sha256: '053eeee10905c46a6bdfda11f8852016e0b0066be4426755359a15718225993a' },
];
