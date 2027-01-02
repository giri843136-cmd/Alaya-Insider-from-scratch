/**
 * WHICH SUPPLIERS HAVE SAID YES — and why it is written down.
 *
 * This module is PURE ON PURPOSE: no `fs`, no database, no storage. The allowlist
 * is read by the browser bundle (a product card has to decide whether a picture
 * may be displayed as a plain <img>), and importing it from `image-intake.ts`
 * dragged the server's whole database stack into the client and broke the build.
 * An allowlist is data; it does not need a connection to anything.
 *
 * The allowlist IS the permission: a host on it can be fetched, stored AND
 * displayed, and a host off it can be neither, no matter what a spreadsheet asks
 * for. Adding a shop to this list is therefore a legal act, not a config tweak —
 * so each entry says who granted what, and the campaign it came from. An entry
 * without a source is a bug, and the guard suite refuses it.
 */
export const SUPPLIER_PERMISSIONS: ReadonlyArray<{
  /** Exact hostname. Subdomains are NOT implied. */
  host: string;
  supplier: string;
  /** Who granted it, in one line an auditor can follow. */
  permission: string;
}> = [
  {
    host: 'cdn.shopify.com',
    supplier: 'ChicMe, STRCH, World of Asaya, Uppercase, Lavie, Salty and Wonderchef',
    permission:
      'ChicMe: owner confirmed the brand permits use of its product images (2026-12-03). STRCH, World of Asaya and Uppercase: joined through the Cuelinks publisher account; owner confirmed 2027-01-02. Lavie (13524), Salty (11241) and Wonderchef (12979): active vCommission campaigns on pub_id 134252 that allow content promotion; owner asked for these networks to be used 2027-01-02.',
  },
  {
    host: 'static.kamaayurveda.com',
    supplier: 'Kama Ayurveda',
    permission: 'Joined through the Cuelinks publisher account; owner confirmed use of its product photos 2027-01-02.',
  },
  {
    host: 'img.forestessentialsindia.com',
    supplier: 'Forest Essentials',
    permission: 'Joined through the Cuelinks publisher account; owner confirmed use of its product photos 2027-01-02.',
  },
  {
    host: 'woodestic.com',
    supplier: 'Woodestic',
    permission: 'Joined Admitad programme 43020 (ad space Alaya Insider), which allows content sites and supplies these photos in its product feed; owner asked for approved feeds to be used 2027-01-02.',
  },
  {
    host: 'assets.ajio.com',
    supplier: 'Ajio',
    permission:
      'Granted through the vCommission publisher account, campaign 10364 / pub_id 134252; owner confirmed 2026-12-10.',
  },
  {
    host: 'img.tatacliq.com',
    supplier: 'Tata CLiQ',
    permission:
      'Granted through the vCommission publisher account, Tata CLiQ Ecommerce CPS campaign (linksredirect.com cid 340004); owner confirmed 2026-12-11.',
  },
];


/** Every host we are willing to fetch a SUPPLIER image from. Exact match. */
const supplierHostsMutable: Set<string> = new Set(SUPPLIER_PERMISSIONS.map((p) => p.host));

// Additional hosts can be granted without a code change via
// SUPPLIER_IMAGE_HOSTS="host1,host2" (comma-separated, exact hostnames).
// Grants should still be recorded in SUPPLIER_PERMISSIONS above with a
// permission note; the env tier exists so a new feed does not wait on a
// deploy. Server-side only in practice: the browser bundle never sees it.
const envHosts = (typeof process !== 'undefined' && process.env?.SUPPLIER_IMAGE_HOSTS || '')
  .split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
for (const h of envHosts) supplierHostsMutable.add(h);
export const SUPPLIER_HOSTS: ReadonlySet<string> = supplierHostsMutable;
export const SUPPLIER_ENV_HOSTS: readonly string[] = envHosts;
