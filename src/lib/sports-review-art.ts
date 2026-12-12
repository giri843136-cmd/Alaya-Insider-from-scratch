/**
 * Sports & Outdoors — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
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

export interface SportsReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const SPORTS_REVIEW_ART: SportsReviewArt[] = [
  { id: 'ALY00228', file: 'aly00228-sports-fitness-outdoors-department-banner.webp', sha256: '0168c0be4cc59864f5e9bbb537785c7d5dbe9d6eae1bbacbab09452b4b633cd2' },
  { id: 'ALY00229', file: 'aly00229-fitness-training-category-card.webp', sha256: '223519ba969f456def71db1eaa0e4c8bb8cefd11526cbff49f462ee579e51796' },
  { id: 'ALY00230', file: 'aly00230-cardio-home-training-subcategory-thumb.webp', sha256: '22e7ec9cfade12bbb2bb592e1b44b224a81676cf024ba510048b57c3dd5f20c4' },
  { id: 'ALY00231', file: 'aly00231-strength-resistance-training-subcategory-thumb.webp', sha256: '569f0f4257b4d1853a49b1ede6f3885a6b44931883e1baa4cc63a0542027081d' },
  { id: 'ALY00232', file: 'aly00232-fitness-accessories-tracking-subcategory-thumb.webp', sha256: '17a6ca86d2f769da17c06dea3afedc197feb9de9ff01e5592b22cad3a34bd723' },
  { id: 'ALY00233', file: 'aly00233-yoga-mindful-movement-category-card.webp', sha256: '9f33f02eb998db34353bebb5618a3bc25bfd88363fad2d378a48c286fc9bd85e' },
  { id: 'ALY00234', file: 'aly00234-yoga-pilates-equipment-subcategory-thumb.webp', sha256: '05205f1eab9fa14c663c5036ec22b8e401d88ebc600a477ec05e27f879d9a639' },
  { id: 'ALY00235', file: 'aly00235-stretching-mobility-tools-subcategory-thumb.webp', sha256: '06014f3a0239d98b83f3c8dfdf51823545482729d1436842ed78ea10342e1da5' },
  { id: 'ALY00236', file: 'aly00236-meditation-movement-comfort-subcategory-thumb.webp', sha256: '478765edbe7fb700f5d19c5348204e7cf0537ecea0d404de3773887b77ecda76' },
  { id: 'ALY00237', file: 'aly00237-team-racket-sports-category-card.webp', sha256: '1b7497e6b39aa37034777329f51f8a1166acb77f78c12832b2af8174d2506bb8' },
  { id: 'ALY00238', file: 'aly00238-football-soccer-basketball-subcategory-thumb.webp', sha256: '06168f760f4bf034b19196706d934f2f34086542713324ee99d947e214372c5d' },
  { id: 'ALY00239', file: 'aly00239-cricket-badminton-subcategory-thumb.webp', sha256: '11fb60228a8177f41fae266cb72a134be0016c4c88e7443084239cba8848a23c' },
  { id: 'ALY00240', file: 'aly00240-tennis-pickleball-court-games-subcategory-thumb.webp', sha256: 'bdbde0bd4b133997a6b0fdc0a6f7a9d830e74dfae8f38429ba8eb3bb4ebd58c9' },
  { id: 'ALY00241', file: 'aly00241-cycling-wheeled-recreation-category-card.webp', sha256: '299b3f1555413f9749add2600ea272a4f17f48319730a404685269ee0e862006' },
  { id: 'ALY00242', file: 'aly00242-bicycles-cycles-subcategory-thumb.webp', sha256: 'bf6441960fa487ac7d6bf73c72725de89e6078ab07444217a89faa61396beea2' },
  { id: 'ALY00243', file: 'aly00243-helmets-protective-gear-subcategory-thumb.webp', sha256: '9500e8356d8328164f660f0f8a23ee7bf2b4ee34e593b30ba23902a2392322d1' },
  { id: 'ALY00244', file: 'aly00244-bike-parts-ride-accessories-subcategory-thumb.webp', sha256: '7802b4c95e91650140009f1ed8e389ede0dd1ad2c67516ffc762255c01677238' },
  { id: 'ALY00245', file: 'aly00245-camping-trail-category-card.webp', sha256: '0dcc8a97924c31e1683a42c95d1c8e0b01b3a18356a90ad66d2936cef021fd94' },
  { id: 'ALY00246', file: 'aly00246-tents-campsite-shelter-subcategory-thumb.webp', sha256: 'a8f70939ca2589c86cdda851caf9fc0e3560d5377648da61f4e71cb479f8ec3d' },
  { id: 'ALY00247', file: 'aly00247-sleep-systems-camp-furniture-subcategory-thumb.webp', sha256: 'edd67b66e942ea835bac28ec223edb9aac7269ecd936442acc98ccbd0811a384' },
  { id: 'ALY00248', file: 'aly00248-hiking-packs-trail-gear-subcategory-thumb.webp', sha256: 'a4bf7f01cb5a8b6d3eb1a38d9a845ccd64cae7ed826be3a8fb138a5a249e950e' },
  { id: 'ALY00249', file: 'aly00249-water-outdoor-recreation-category-card.webp', sha256: 'e7c74b6e5a0868bfc99dfb555076d668816b09287df7d474667913ea4364de61' },
  { id: 'ALY00250', file: 'aly00250-swimming-pool-essentials-subcategory-thumb.webp', sha256: '9614b9c0e49ac0334110d7184deba1b54224ae340cf8a8c8a15ae321c0c2284e' },
  { id: 'ALY00251', file: 'aly00251-fishing-boating-accessories-subcategory-thumb.webp', sha256: '0cd6339128ea33d40a9dc676505e9b9e197d37bf2e205c2452f9712eede54034' },
  { id: 'ALY00252', file: 'aly00252-lawn-games-outdoor-leisure-subcategory-thumb.webp', sha256: '3fd4374e89c347ac77fd38ec6c43f0e4bb5b79f8081fa78c7f6f4202927cc67d' },
  { id: 'ALY00253', file: 'aly00253-sports-lifestyle-fan-gear-category-card.webp', sha256: '96737f30d65d939a5e0e870a6fef86ca14265cf0b0735c662c1878e816bfc0ac' },
  { id: 'ALY00254', file: 'aly00254-sports-bags-equipment-storage-subcategory-thumb.webp', sha256: '107bd6a37a95570a51f9ba69c7d78d754d2e70139ed82af078a3a1fca4fcf670' },
  { id: 'ALY00255', file: 'aly00255-team-fan-apparel-accessories-subcategory-thumb.webp', sha256: 'abb6007a58b51f50b66ec4ff5f7732dd4ec6252ba49fe7969faed49fd1b8c94c' },
];
