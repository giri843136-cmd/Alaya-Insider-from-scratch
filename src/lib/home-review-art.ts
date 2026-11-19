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
  { id: 'ALY00165', file: 'aly00165-home-kitchen-department-banner.webp', sha256: 'a4338ec6ec966f9bce592e2ad6f41978564779bb15e1ebd175acd6a0c2287717' },
  { id: 'ALY00166', file: 'aly00166-home-decor-category-card.webp', sha256: 'abc806a2b93f86db5c998aee0f6ea7ee8dbd268d494fa4df520d43a3e8327039' },
  { id: 'ALY00167', file: 'aly00167-decor-styling-subcategory-thumb.webp', sha256: 'b1db1ab28dce3402b73ce2d5a77f4de1d6bfdfc18d78da5ef916ffce6c7190e2' },
  { id: 'ALY00168', file: 'aly00168-wall-art-mirrors-subcategory-thumb.webp', sha256: '6db084a5b411a35d0a93e140031712fff2e0dcca3b8ddedd0e5b06d93f982b76' },
  { id: 'ALY00169', file: 'aly00169-home-fragrance-atmosphere-subcategory-thumb.webp', sha256: 'd1053fdbbc76252d90829d98ca2bbd2e7f2ac17261ad440acd7e354f31b9946d' },
  { id: 'ALY00170', file: 'aly00170-rugs-soft-flooring-subcategory-thumb.webp', sha256: 'dfea39508c65cd71a701a05c2123fcb4010981f6afe3a2f0cb6e3a56eff9bafd' },
  { id: 'ALY00171', file: 'aly00171-furniture-by-room-category-card.webp', sha256: '845148a9ce905876a011696294193b7af28af584f96bcfc7c1a4cb2dc4c0b5a1' },
  { id: 'ALY00172', file: 'aly00172-living-room-furniture-subcategory-thumb.webp', sha256: '3ef1751c13d965c84d3069faf7a77face6d8df9feb0caf0aa9642454caad8c78' },
  { id: 'ALY00173', file: 'aly00173-bedroom-furniture-subcategory-thumb.webp', sha256: '6062674426e9aba7ef73bcaac694172a64fe0d66daa27f45f6f8f6af289a6b7d' },
  { id: 'ALY00174', file: 'aly00174-dining-kitchen-furniture-subcategory-thumb.webp', sha256: 'e37fd0421f01b16af636b9ff926a3d7e5c07dedc09709d40b7e13388806ffd3a' },
  { id: 'ALY00175', file: 'aly00175-home-office-furniture-subcategory-thumb.webp', sha256: '674c19e0819ba8f72699205ba83e6793caca3e16fe004ebfe7ffd533f46288cb' },
  { id: 'ALY00176', file: 'aly00176-little-rooms-subcategory-thumb.webp', sha256: 'daad72466f8be0538975a6c3fc66c33d2b0cb0b16313cd0d8f3ab4caad24e26b' },
  { id: 'ALY00177', file: 'aly00177-dreamland-essentials-category-card.webp', sha256: 'b72464db634d6738ce7b59af25f150bac34f43cec41018874611606e66e55fcd' },
  { id: 'ALY00178', file: 'aly00178-bed-linen-sheet-sets-subcategory-thumb.webp', sha256: '8ff2d0eff2d20b553b28ddb152206f2e0a51ff491e626d23ee470d6acbda143b' },
  { id: 'ALY00179', file: 'aly00179-pillows-duvets-blankets-subcategory-thumb.webp', sha256: '039c1c586fe3efdc27a780cdafa302f4bccd8ff4529bf398722aef110ef2e1be' },
  { id: 'ALY00180', file: 'aly00180-mattress-comfort-protection-subcategory-thumb.webp', sha256: '7950cfa762f285c3a4f0cb15387d7c434b61c564ebf23b3b97c1ab0993fea19e' },
  { id: 'ALY00181', file: 'aly00181-the-kitchen-table-category-card.webp', sha256: 'f6defe09965e12a1c701d47dda79b23d26806a71aaefecf08fad4d3d4a6c7e24' },
  { id: 'ALY00182', file: 'aly00182-cookware-bakeware-subcategory-thumb.webp', sha256: '132e4c1dd1c95b50a5ef75da76d4d89f6d616d48a75f382bf49f01e925b82068' },
  { id: 'ALY00183', file: 'aly00183-dinnerware-drinkware-subcategory-thumb.webp', sha256: '2dc88269cf37b3b2931b79134427a50b1dcd6282367b74ef283efe8291b027db' },
  { id: 'ALY00184', file: 'aly00184-kitchen-tools-utensils-subcategory-thumb.webp', sha256: '27b4f909dab87dc424f2977768256e7d83048e626325e57182c5d0794a3d24fe' },
  { id: 'ALY00185', file: 'aly00185-food-storage-kitchen-organisation-subcategory-thumb.webp', sha256: '158b4ed1be7c080a5c0c882a1e4a5041bee15cb090188b9a8ede6239aaad20ee' },
  { id: 'ALY00186', file: 'aly00186-coffee-tea-rituals-subcategory-thumb.webp', sha256: '3aef699b81341a7e155dd28ed67b2d9299f286825669b1df63bcc9cf8f8482a8' },
  { id: 'ALY00187', file: 'aly00187-bath-rituals-category-card.webp', sha256: '448d40d794df02c20e25cf9463299a0a1731ddc5bd786b63cf3991851fa135d6' },
  { id: 'ALY00188', file: 'aly00188-towels-bath-linen-subcategory-thumb.webp', sha256: 'cf50aef462cc5d20080613634a17f82f07740db1db3466c98f58ddf3c30d613f' },
  { id: 'ALY00189', file: 'aly00189-shower-bath-accessories-subcategory-thumb.webp', sha256: '5ff9028f1bb417f61995134b129ec5abe69752aff24e33a65c290f864aa3f453' },
  { id: 'ALY00190', file: 'aly00190-bathroom-storage-mirrors-subcategory-thumb.webp', sha256: '0c203685fb53c6025e618f52f858561d7e51f850ae4b78faa9f6506c4cbf3f39' },
  { id: 'ALY00191', file: 'aly00191-organised-living-category-card.webp', sha256: '77f1a12b58a7dcc78faf71855a25465cc631596441bf8a42f64408b3815e7b73' },
  { id: 'ALY00192', file: 'aly00192-baskets-bins-containers-subcategory-thumb.webp', sha256: 'f8d7576a60b3b58e8ba94c672f9408fda68ac3c2534714dfe96452503cf1cffc' },
  { id: 'ALY00193', file: 'aly00193-closet-wardrobe-organisation-subcategory-thumb.webp', sha256: '13ef4f745d6dc915a537c6ab5e785b55a1271f26064cb4c1eff3f097ab89a038' },
  { id: 'ALY00194', file: 'aly00194-entryway-everyday-drop-zones-subcategory-thumb.webp', sha256: '4a016f544acfca728f74ae0b7cc2cebb3d53084565db92b93a0c25ee36b59124' },
  { id: 'ALY00195', file: 'aly00195-home-care-cleaning-category-card.webp', sha256: '4399e89121809ca792aef123728447ae9b2630f04e10296fb068b244db6a23a5' },
  { id: 'ALY00196', file: 'aly00196-the-cleaning-cupboard-subcategory-thumb.webp', sha256: '9e43680a0eee9705b9cd178566e873d02b8337a612c0f2e929f2b2f20a97c1a1' },
  { id: 'ALY00197', file: 'aly00197-fabric-care-subcategory-thumb.webp', sha256: 'd59ab93f48addfb88fe3c0399a0ba10985a6816761369178dcc8c3a1d52309f4' },
  { id: 'ALY00198', file: 'aly00198-floor-care-subcategory-thumb.webp', sha256: '01413feea8e7ffc1bb4453511a3f21871aba96d0701d0314c0e9d4c3e5aa3cac' },
  { id: 'ALY00199', file: 'aly00199-light-ventilation-category-card.webp', sha256: '735c181bec28e7d237b21b001899440d7693cc460d24e8a907e5e688c8f38800' },
  { id: 'ALY00200', file: 'aly00200-indoor-lighting-subcategory-thumb.webp', sha256: '168593cbd36ca0080f47ac8a96e5e2862f81971ed9936f3b807567c9d507f6c2' },
  { id: 'ALY00201', file: 'aly00201-task-desk-lighting-subcategory-thumb.webp', sha256: '62cc362ce493b42327d3c2158bc261be9e8cf6a493515aa2ba6c4a25fa6a46d7' },
  { id: 'ALY00202', file: 'aly00202-fans-ventilation-accessories-subcategory-thumb.webp', sha256: '8ef8ead273da32f16f83aea2e58f924d132272593f2899ff128bac8d6e3f0650' },
];
