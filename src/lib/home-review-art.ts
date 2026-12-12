/**
 * Home, Furniture & Kitchen — the owner's reviewed category-image set (uploaded to main,
 * Unit DEPT-ART adoption 2026-11-19).
 *
 * 38 assets: 1 department banner, 8 category cards and
 * 29 subcategory thumbnails, all flat under public/images/categories.
 * The wide category-banner files are not adopted: the row model stores ONE
 * image and every tile renders 4:3, so the card is the rendered crop.
 *
 * Each entry is pinned by its stable node id (ALY#####), exact filename and
 * SHA-256, so the boot pass wires only verified bytes. Generated from the
 * uploaded filenames; do not hand-edit.
 */

export interface HomeReviewArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories */
  file: string;
  /** SHA-256 of the delivered asset */
  sha256: string;
}

export const HOME_REVIEW_ART: HomeReviewArt[] = [
  { id: 'ALY00165', file: 'aly00165-home-kitchen-department-banner.webp', sha256: '2df5bbaf363aa5a2eda314fb88e607a169fc21c8c52ff2516bacd9c867d1483d' },
  { id: 'ALY00166', file: 'aly00166-home-decor-category-card.webp', sha256: '7d4e39ad09b06dfd5669c44aeb58ad8d35f86f75a0aa6abb8c2cd0fda9187b9a' },
  { id: 'ALY00167', file: 'aly00167-decor-styling-subcategory-thumb.webp', sha256: '9fe696bb023b4fd5193951f9a4c2823f83904a67b174929507408e1b5b753baf' },
  { id: 'ALY00168', file: 'aly00168-wall-art-mirrors-subcategory-thumb.webp', sha256: 'b1b1fca68db2a2ba7225343f0a26dc850c293716e50f52fb79441c177dd0d488' },
  { id: 'ALY00169', file: 'aly00169-home-fragrance-atmosphere-subcategory-thumb.webp', sha256: '9ddb45320efc0ba5ae27606b2bd4eb426823e876a78d1719d75b95a867fa4a85' },
  { id: 'ALY00170', file: 'aly00170-rugs-soft-flooring-subcategory-thumb.webp', sha256: '27df30afb8bf05a6a6ea0d5c1700450a6aff7efe20abc8ac1e42c6ff640b8200' },
  { id: 'ALY00171', file: 'aly00171-furniture-by-room-category-card.webp', sha256: 'da2a15971ba2c33055a64142fa9487fb49415dd4d2a14df7c081f32b625bacb9' },
  { id: 'ALY00172', file: 'aly00172-living-room-furniture-subcategory-thumb.webp', sha256: '3fbd3b2137c5bec16f45ece314590f56dd5e479f229b3fd842569864411c6130' },
  { id: 'ALY00173', file: 'aly00173-bedroom-furniture-subcategory-thumb.webp', sha256: '647ee376cfe1f73e6c3a5c78fe7a4b7b45d9db52a18a335f4a26f08dfee0e8da' },
  { id: 'ALY00174', file: 'aly00174-dining-kitchen-furniture-subcategory-thumb.webp', sha256: '1574cdfa81032fa722c358a29cf002ac570cc4971824e08fb10b1e032a675aca' },
  { id: 'ALY00175', file: 'aly00175-home-office-furniture-subcategory-thumb.webp', sha256: 'ba85a9c4b6fe28925278e4bb8d5b4aa97e3f472ecb1967848ccd91e32113db64' },
  { id: 'ALY00176', file: 'aly00176-little-rooms-subcategory-thumb.webp', sha256: '26f8667c1a0c37c43ff0d6c38f9e5247b25e13a400bfba957ef6ef1c8f7d107a' },
  { id: 'ALY00177', file: 'aly00177-dreamland-essentials-category-card.webp', sha256: 'e9ebe356ebcaed1599f1d56bf15ec1a46e4ff6c5465372c7264f4bde8fd0a470' },
  { id: 'ALY00178', file: 'aly00178-bed-linen-sheet-sets-subcategory-thumb.webp', sha256: '163984c36cf10a882386502bc1cb9363c001c618e191f34b713fb1dd468c4536' },
  { id: 'ALY00179', file: 'aly00179-pillows-duvets-blankets-subcategory-thumb.webp', sha256: '9f51a985db6640d337fbb6303dba8fe6639b57c41dbdad742c430bb6f3bd31ac' },
  { id: 'ALY00180', file: 'aly00180-mattress-comfort-protection-subcategory-thumb.webp', sha256: 'a8ce36463bf355ab0783476434ad5d91988949d68b52cc35656987b7cbaf9cb0' },
  { id: 'ALY00181', file: 'aly00181-the-kitchen-table-category-card.webp', sha256: 'c938ab37dc06c534c7b60c8ff3df8078ac997d8c0d3ce0a0dd151852b5a2adae' },
  { id: 'ALY00182', file: 'aly00182-cookware-bakeware-subcategory-thumb.webp', sha256: '46746859891441d0bfad77cc293cecd1a39c25fac3e2a8b31c2d26f7ae17e5e9' },
  { id: 'ALY00183', file: 'aly00183-dinnerware-drinkware-subcategory-thumb.webp', sha256: '98f9529396ff121a31a4086957488dc3c190840bd1e78bec9f8552b2716b61c3' },
  { id: 'ALY00184', file: 'aly00184-kitchen-tools-utensils-subcategory-thumb.webp', sha256: '7507d414117346c81df54f9987802d44efed477a5d25b9375c094623331811bc' },
  { id: 'ALY00185', file: 'aly00185-food-storage-kitchen-organisation-subcategory-thumb.webp', sha256: '9ca02538752cd7ee60f9809aa0b123c8732db3925e151edafe6155190acfaa0d' },
  { id: 'ALY00186', file: 'aly00186-coffee-tea-rituals-subcategory-thumb.webp', sha256: '74d5bb5ffcea4295e6c28d2079c3d7be344cd19e8dae67a3fedbfe0cf3983950' },
  { id: 'ALY00187', file: 'aly00187-bath-rituals-category-card.webp', sha256: '4153d7388a72ca9f08f05cf5431fe4a90b60e413ee82b430a6923fd7b69f5738' },
  { id: 'ALY00188', file: 'aly00188-towels-bath-linen-subcategory-thumb.webp', sha256: '08e74a8458a615a35d4a0d0933cd2b0f866b23993acead670b356cb830ac9042' },
  { id: 'ALY00189', file: 'aly00189-shower-bath-accessories-subcategory-thumb.webp', sha256: '1ab51e7ccb72950414526e550a7674d9752ea4c60e781c984633c38a9b6d18aa' },
  { id: 'ALY00190', file: 'aly00190-bathroom-storage-mirrors-subcategory-thumb.webp', sha256: '9cfb2904a530e6013fc0099655485e98a528b84093b7dbdae0732bce85c437ce' },
  { id: 'ALY00191', file: 'aly00191-organised-living-category-card.webp', sha256: 'f805406c42e39d8e068b73893c3a9ff293f123c29d088d67f930fcf0d273ec98' },
  { id: 'ALY00192', file: 'aly00192-baskets-bins-containers-subcategory-thumb.webp', sha256: '39a39a73cc1eb74131998cf98a417edee0d1d32acee7e6bf35c8599454a4611f' },
  { id: 'ALY00193', file: 'aly00193-closet-wardrobe-organisation-subcategory-thumb.webp', sha256: '1372e8835eb1b3b7191dd16b73fad291a9539459cdd32e7a0e3071dc8358cd5b' },
  { id: 'ALY00194', file: 'aly00194-entryway-everyday-drop-zones-subcategory-thumb.webp', sha256: '867776bf53a4531d750ed470b94383032682df79f64e503311c3628a88990ed2' },
  { id: 'ALY00195', file: 'aly00195-home-care-cleaning-category-card.webp', sha256: 'a0e8f06a186349ee23ebfdc90b2c5933a5be5c2554afb262053a2810808593af' },
  { id: 'ALY00196', file: 'aly00196-the-cleaning-cupboard-subcategory-thumb.webp', sha256: 'f9c6f54ee7a626bbcb8722800a8bf26c9f312567a4d721f656ada18158948186' },
  { id: 'ALY00197', file: 'aly00197-fabric-care-subcategory-thumb.webp', sha256: '0466267f16e5e94bd63cbcfcdc2faaacb280216cc4f92af6d262c162178354cf' },
  { id: 'ALY00198', file: 'aly00198-floor-care-subcategory-thumb.webp', sha256: 'a7d8b39ce211c2f7dff176ddb6b1838574fda1376bd3fc6c07365ae9dab0051f' },
  { id: 'ALY00199', file: 'aly00199-light-ventilation-category-card.webp', sha256: 'ee42eb02dd729e4e8fcc7631d8715bf9f006bae8efc47441820949ce0909b40d' },
  { id: 'ALY00200', file: 'aly00200-indoor-lighting-subcategory-thumb.webp', sha256: 'daeb75ac600bdc98979db5c2c98d873b4e7cff8f40a25cebcc0a110c1260ec82' },
  { id: 'ALY00201', file: 'aly00201-task-desk-lighting-subcategory-thumb.webp', sha256: '54637dfa8b2da86bfb4de8e6e688def6e7b1480e13a693f8e331a3ce27c91f03' },
  { id: 'ALY00202', file: 'aly00202-fans-ventilation-accessories-subcategory-thumb.webp', sha256: '8d7003a011cdcc766cebeb962458d5116b8060f0d3a9e303c577012233002cf5' },
];
