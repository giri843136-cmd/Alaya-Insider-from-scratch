/**
 * GUARD — Tata CLiQ's listing photographs are permitted, and only from the CDN.
 *
 * Owner, 2026-12-11: "i have all permissions" — granted through the same
 * vCommission publisher account that carries the Ajio campaign. The allowlist
 * IS the permission, so this file pins three separate facts that each go wrong
 * quietly on their own:
 *
 *   1. the granted host is fetchable (otherwise all 83 rows are refused);
 *   2. the SHOP host is not — `www.tatacliq.com` is a page, not an image CDN,
 *      and granting it would let a row fetch an HTML page and store it as a
 *      product photo;
 *   3. a lookalike domain that merely ends in the supplier's name is refused,
 *      so the exact-host rule cannot be relaxed by accident.
 */
import { supplierImageKey, isSupplierImageUrl, SUPPLIER_PERMISSIONS } from '@/lib/image-intake';

/** The shape the Tata CLiQ listing gallery actually hands out. */
const CDN_IMAGE =
  'https://img.tatacliq.com/images/i3/437Wx649H/MP000000004163256_437Wx649H_20190105023330.jpeg';

describe('Tata CLiQ supplier images', () => {
  it('records the grant with a supplier, a campaign and a date', () => {
    const entry = SUPPLIER_PERMISSIONS.find((p) => p.host === 'img.tatacliq.com');
    expect(entry).toBeDefined();
    expect(entry!.supplier).toBe('Tata CLiQ');
    expect(entry!.permission).toMatch(/vCommission/);
    expect(entry!.permission).toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it('fetches a real listing image from the granted CDN', () => {
    expect(isSupplierImageUrl(CDN_IMAGE)).toBe(true);
    expect(supplierImageKey(CDN_IMAGE)).toMatch(/^[0-9a-f]{16}$/);
    // Stable: the same photo twice is one file, not two.
    expect(supplierImageKey(CDN_IMAGE)).toBe(supplierImageKey(CDN_IMAGE));
    // Different photo, different key.
    expect(supplierImageKey(CDN_IMAGE)).not.toBe(
      supplierImageKey(CDN_IMAGE.replace('20190105023330', '20190105023337')),
    );
  });

  it('refuses the shop page host — a page is not a photograph', () => {
    expect(supplierImageKey('https://www.tatacliq.com/images/i3/x.jpeg')).toBeNull();
    expect(supplierImageKey('https://tatacliq.com/images/i3/x.jpeg')).toBeNull();
  });

  it('refuses lookalikes, other schemes, and unpermitted subdomains', () => {
    expect(supplierImageKey('https://img.tatacliq.com.evil.test/x.jpeg')).toBeNull();
    expect(supplierImageKey('http://img.tatacliq.com/images/i3/x.jpeg')).toBeNull(); // https only
    expect(supplierImageKey('https://otheraccount.img.tatacliq.com/x.jpeg')).toBeNull();
  });

  it('does not widen the Ajio grant while adding Tata CLiQ', () => {
    // Each supplier keeps its own host; one grant never implies the other.
    expect(supplierImageKey('https://assets.ajio.com/medias/sys_master/root/a/1/-x-MODEL.jpg')).not.toBeNull();
    expect(supplierImageKey('https://img.tatacliq.com/images/i3/x.jpeg')).not.toBeNull();
    expect(SUPPLIER_PERMISSIONS.filter((p) => p.host === 'img.tatacliq.com')).toHaveLength(1);
  });
});
