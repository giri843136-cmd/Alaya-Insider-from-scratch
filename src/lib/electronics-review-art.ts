/**
 * Electronics & Computing — the owner's reviewed category-image set.
 *
 * 36 assets: the department banner (ALY00001, owner upload 2026-11-21),
 * 8 category cards and 27 subcategory thumbnails.
 *
 * Source of record: the package manifest. Each entry is pinned by its stable
 * node id (ALY#####), exact filename and SHA-256, so the boot pass wires only
 * verified bytes. Generate with the manifest; do not hand-edit.
 */

export interface ElectronicsArt {
  /** taxonomy node id (ALY#####) */
  id: string;
  /** exact file name under public/images/categories/electronics */
  file: string;
  /** SHA-256 of the delivered WebP */
  sha256: string;
}

export const ELECTRONICS_REVIEW_ART: ElectronicsArt[] = [
  // SUPERSEDED 2026-11-21 (owner upload): the package shipped no department
  // banner for Electronics; the owner has now delivered one, so ALY00001 is
  // part of the set and the row no longer keeps its pre-plan electronics.jpg.
  { id: 'ALY00001', file: 'aly00001-electronics-department-banner.webp', sha256: '4371ebfb94ee5a9431deacb7a34a7f6e7f0ffa97896e414ee48f945446bb77ff' },
  { id: 'ALY00002', file: 'aly00002-personal-tech-mobile-category-card.webp', sha256: '3adc5e7b86d96254b6efc6011f5e6beca1c20f30cf83d13d243760e4705c6d8f' },
  { id: 'ALY00003', file: 'aly00003-smartphones-feature-phones-subcategory-thumb.webp', sha256: 'fb5584c8702c6affe0babd471501cb2232b3656285d48e863b6d2a474e26fac3' },
  { id: 'ALY00004', file: 'aly00004-phone-protection-charging-subcategory-thumb.webp', sha256: 'aa045eaea03a3d82c77d0cf04a3d098a1df1171cf29b29b306effd85e8a20dcb' },
  { id: 'ALY00005', file: 'aly00005-tablets-e-readers-subcategory-thumb.webp', sha256: '3d585ea4bf320728c6f2a9ca1a4448dbe85c586248bcb6c8aaa36e83750d895a' },
  { id: 'ALY00006', file: 'aly00006-computers-work-category-card.webp', sha256: '50c0d8b57aec98fb7db6607fbc72c62ecee0739ca6910687957fc171a25bf500' },
  { id: 'ALY00007', file: 'aly00007-laptops-notebooks-subcategory-thumb.webp', sha256: '2561baddc583d0e69242377121a8df26594a69f6ce2cf06ca0396b71e37a8d66' },
  { id: 'ALY00008', file: 'aly00008-desktop-pcs-components-subcategory-thumb.webp', sha256: '702b1208970decf3dee454ee85b64fdf13feaee05b5351a6d83e8edb820a7eea' },
  { id: 'ALY00009', file: 'aly00009-monitors-everyday-peripherals-subcategory-thumb.webp', sha256: '7ba8860f844b99987fea20266fa602a29f5613668f19d34693487f58dc1799dd' },
  { id: 'ALY00010', file: 'aly00010-storage-printing-networking-subcategory-thumb.webp', sha256: '0723603b8b8ed6a4eeaa8d0c2145fa63d0db16ff1042fa8581898334c0fc7240' },
  { id: 'ALY00011', file: 'aly00011-audio-listening-category-card.webp', sha256: '5cccd3a9a4b934f11f32a7e33530e48806fe6d9351da9df64b34ade9529e5d19' },
  { id: 'ALY00012', file: 'aly00012-headphones-earbuds-subcategory-thumb.webp', sha256: '3e6e8de313443fb51c8dd613f256c8215828dbbfb04c4354676dc8f6e3f6ed76' },
  { id: 'ALY00013', file: 'aly00013-speakers-soundbars-subcategory-thumb.webp', sha256: '5e5b34946cc36ace727d3642730bdf75cc7dfb59984e4587031cd700cc4feef4' },
  { id: 'ALY00014', file: 'aly00014-home-audio-turntables-subcategory-thumb.webp', sha256: 'e2dfe7f472ee1e29fef472d05d48994b9cb5fc0cc1d32888089a1afb698689e0' },
  { id: 'ALY00015', file: 'aly00015-microphones-creator-audio-subcategory-thumb.webp', sha256: '9db94000b8cd6c9c84974a9e21e222958749c470e3ba8404242c7efed8821f32' },
  { id: 'ALY00016', file: 'aly00016-home-tech-entertainment-category-card.webp', sha256: '030db68014f7389c5ef6deccb94635d17b1cf90fa1afe01fd2a862faaae30a5f' },
  { id: 'ALY00017', file: 'aly00017-tvs-streaming-subcategory-thumb.webp', sha256: 'd8e6ce077e4dd1406fd1730c2ec4723ae4eedd96b767936e2308d417f4f84ff4' },
  { id: 'ALY00018', file: 'aly00018-projectors-home-cinema-subcategory-thumb.webp', sha256: 'e6406f1363f0e3769213200de5c6fc0e87f96624fa4b1524051856e62e79d71d' },
  { id: 'ALY00019', file: 'aly00019-smart-home-wi-fi-subcategory-thumb.webp', sha256: 'a5386ef013a8a74cf12a3ba6af6648c016cb1d9ec65d1f9f91e876aa0275af40' },
  { id: 'ALY00020', file: 'aly00020-home-security-sensors-subcategory-thumb.webp', sha256: '92f33e7ff95ae0feb9331efbcc3f4b854401f878be1cacfdfa036b7a650594e0' },
  { id: 'ALY00021', file: 'aly00021-cameras-creative-tech-category-card.webp', sha256: '7b7245df7d3df4227048621196f9a9b6a7c123e79acec1afe1c7f5af24b6d004' },
  { id: 'ALY00022', file: 'aly00022-cameras-lenses-subcategory-thumb.webp', sha256: 'ccb9d6abe230129768a05bf32d96ee7e0b91a3feb232f483b95bad2aa0d40244' },
  { id: 'ALY00023', file: 'aly00023-photo-video-accessories-subcategory-thumb.webp', sha256: 'c5b205d1c4937d3e73010a1e27fccbe59a8d67fd082861fe8897646dbe2bc776' },
  { id: 'ALY00024', file: 'aly00024-drones-action-cameras-subcategory-thumb.webp', sha256: 'f5e05e19fa21f951c2b7f51517c9b3b1f120c16c945f10a850603e1f8aa7f484' },
  { id: 'ALY00025', file: 'aly00025-wearables-personal-tech-category-card.webp', sha256: 'ccaaa2fc9f20f1926fe498da9073685217f6d61f9e3f5ebeb23c3770af8e384d' },
  { id: 'ALY00026', file: 'aly00026-smartwatches-subcategory-thumb.webp', sha256: '892b4af6573d3ac22eb2cfb9890da3b86b38b7c489428ac4d7b9eb81efb0b5b4' },
  { id: 'ALY00027', file: 'aly00027-fitness-trackers-smart-rings-subcategory-thumb.webp', sha256: '50b6e1c3e222b264a2372828273694694ca643d8d5f3915fcfedaad852cde467' },
  { id: 'ALY00028', file: 'aly00028-smart-eyewear-personal-devices-subcategory-thumb.webp', sha256: '60d4a9a444ca2a314b267d721f870246ffaf1e109abdb00cd142411f91af661a' },
  { id: 'ALY00029', file: 'aly00029-gaming-play-category-card.webp', sha256: 'e0ed77b43548b70f78ec58d845d176c24223a097bde99c086925611025185aef' },
  { id: 'ALY00030', file: 'aly00030-consoles-handheld-gaming-subcategory-thumb.webp', sha256: '3f847209dbf39874b72ff8f2d47e57dd646d251f76ed64c9abd133bffb7dd68d' },
  { id: 'ALY00031', file: 'aly00031-games-controllers-accessories-subcategory-thumb.webp', sha256: '84c61da211476d4310b651d983d3b35015d7e67752ac1b1dd85a1481091d2afa' },
  { id: 'ALY00032', file: 'aly00032-pc-gaming-virtual-reality-subcategory-thumb.webp', sha256: 'ff2c22dd330eb9503daa96ae2184e854874726ca677c28341535935533dfc577' },
  { id: 'ALY00033', file: 'aly00033-power-connectivity-category-card.webp', sha256: '1948008969295e4a84994a72663d3bc7687501c8f61a056ac035abd2f564dc99' },
  { id: 'ALY00034', file: 'aly00034-chargers-cables-adapters-subcategory-thumb.webp', sha256: 'de7d3f99586e0bae6feb0ad5349768490898063fc28edc2b3a00c9929283d03c' },
  { id: 'ALY00035', file: 'aly00035-batteries-portable-power-subcategory-thumb.webp', sha256: 'e42e30a3f86be41fd36547bdfe3e998e2acaefd68c1ac185c633313658547a8c' },
  { id: 'ALY00036', file: 'aly00036-hubs-protection-backup-power-subcategory-thumb.webp', sha256: 'c11a8d03a9c25aaaedb281eb66082aeb796d443bf3339c03945a52c1579aba15' },
];
