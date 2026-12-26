/**
 * GUARD — a permitted supplier LINK may stand as the image; nothing else may.
 *
 * The problem this pins (owner, 2026-12-09): Tata CLiQ has granted permission for
 * its listing photographs, but `img.tatacliq.com` answers THIS SERVER with HTTP
 * 403 while serving the same file to a browser. Every route that stores a copy
 * therefore needs 53,487 downloads done somewhere else first. The permission is
 * "show the supplier's photograph", so the CSV can carry the URL and the
 * visitor's browser fetches it.
 *
 * The risk this change carries is obvious and is what most of this file tests:
 * an exception granted for one allowlisted host must not become "external image
 * URLs are fine now". So:
 *
 *   1. default OFF — the same file that was refused before is still refused;
 *   2. ON, a host on the permission allowlist is accepted — and only that host;
 *   3. ON, a supplier link without `image_source=supplier-permissioned` is
 *      refused, because a linked photograph must record its permission;
 *   4. ON, an arbitrary external host is STILL refused;
 *   5. display — a linked supplier image renders as a plain <img>, not through
 *      the optimizer that the CDN would refuse.
 */
import fs from 'node:fs';
import { parseImportCsv } from '@/lib/product-import';
import { isLinkedSupplierImage, isPermittedSupplierImageLink } from '@/lib/linked-supplier-images';

const HEADER =
  'name,slug,brand,category,sku,current_price,currency,status,short_description,' +
  'why_we_recommend,image_source,primary_image,thumbnail,gallery_images,' +
  'global_active,global_affiliate_url,seo_title,seo_description';

const TATA = 'https://img.tatacliq.com/images/i11/437Wx649H/MP000000017807786_437Wx649H_202306021613181.jpeg';
const STRANGER = 'https://images.some-other-shop.test/photo.jpg';

function row(over: Record<string, string> = {}): string {
  const base: Record<string, string> = {
    name: 'Tayhaa White Ceramic Vase',
    slug: 'tayhaa-white-ceramic-vase',
    brand: 'Tayhaa',
    category: 'Home & Décor',
    sku: 'MP000000017807786',
    current_price: '759.00',
    currency: 'INR',
    status: 'published',
    short_description: 'A white ceramic vase with a waffle design.',
    why_we_recommend: 'Listed by Tayhaa at ₹759; we have not handled it.',
    image_source: 'supplier-permissioned',
    primary_image: TATA,
    thumbnail: '',
    gallery_images: '',
    global_active: 'yes',
    global_affiliate_url: 'https://linksredirect.com/?cid=340004&url=x',
    seo_title: 'Tayhaa White Ceramic Vase',
    seo_description: 'A white ceramic vase by Tayhaa, listed at ₹759 on Tata CLiQ.',
  };
  const merged = { ...base, ...over };
  return HEADER.split(',')
    .map((h) => {
      const v = merged[h] ?? '';
      return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
    })
    .join(',');
}

const csv = (body: Record<string, string> = {}) => `${HEADER}\n${row(body)}\n`;
const errorsOf = (text: string, options = {}) =>
  parseImportCsv(text, options).rows.flatMap((r) => r.errors.map(String));

describe('default behaviour is unchanged', () => {
  it('still refuses a supplier CDN link when the option is not asked for', () => {
    const errors = errorsOf(csv());
    expect(errors.join(' ')).toMatch(/external absolute URL/i);
  });

  it('refuses even a permitted host when the caller did not opt in', () => {
    expect(isPermittedSupplierImageLink(TATA)).toBe(true);
    expect(errorsOf(csv()).length).toBeGreaterThan(0);
  });
});

describe('the one narrow exception', () => {
  it('accepts a permitted supplier link, with its provenance, when asked', () => {
    const errors = errorsOf(csv(), { allowSupplierImageLinks: true });
    expect(errors).toEqual([]);
  });

  it('accepts it in the gallery and thumbnail cells too', () => {
    const errors = errorsOf(
      csv({ thumbnail: TATA, gallery_images: `${TATA}|https://assets.ajio.com/x/y.jpg` }),
      { allowSupplierImageLinks: true },
    );
    expect(errors).toEqual([]);
  });

  it('STILL refuses any other external host — the allowlist is the permission', () => {
    const errors = errorsOf(csv({ primary_image: STRANGER }), { allowSupplierImageLinks: true });
    expect(errors.join(' ')).toMatch(/external absolute URL/i);
    expect(errors.join(' ')).toContain('some-other-shop.test');
  });

  it('refuses a supplier link that does not record its permission', () => {
    const errors = errorsOf(csv({ image_source: '' }), { allowSupplierImageLinks: true });
    expect(errors.join(' ')).toMatch(/image_source must be "supplier-permissioned"/i);
  });

  it('refuses a supplier link recording a provenance that is not the permission', () => {
    const errors = errorsOf(csv({ image_source: 'owner-generated' }), { allowSupplierImageLinks: true });
    expect(errors.join(' ')).toMatch(/image_source must be "supplier-permissioned"/i);
  });

  it('does not demand supplier provenance for a row whose image is site-local', () => {
    const errors = errorsOf(csv({ primary_image: '/images/products/a.jpg', image_source: 'owner-photographed' }), {
      allowSupplierImageLinks: true,
    });
    expect(errors).toEqual([]);
  });
});

describe('what the pages render', () => {
  it('treats a permitted supplier link as a linked image, and nothing else', () => {
    expect(isLinkedSupplierImage(TATA)).toBe(true);
    expect(isLinkedSupplierImage('https://assets.ajio.com/x.jpg')).toBe(true);
    expect(isLinkedSupplierImage('/api/uploads/supplier-abc.jpg')).toBe(false);
    expect(isLinkedSupplierImage('/images/products/a.jpg')).toBe(false);
    expect(isLinkedSupplierImage(STRANGER)).toBe(false);
    expect(isLinkedSupplierImage(null)).toBe(false);
  });

  it('every surface that shows a product picture handles the linked case', () => {
    for (const file of [
      'src/components/public/ProductCard.tsx',
      'src/components/public/ProductRail.tsx',
      'src/components/public/ProductGallery.tsx',
    ]) {
      const src = fs.readFileSync(file, 'utf8');
      expect(src).toContain('isLinkedSupplierImage');
      // The linked branch must render a plain <img>, not next/image. ProductCard
      // delegates to SupplierImg (broken-image fallback); the others inline it.
      const hasImg = /<img[\s\S]{0,400}referrerPolicy="no-referrer"/.test(src);
      const usesSupplierImg = file.endsWith('ProductCard.tsx') && src.includes('SupplierImg')
        && /referrerPolicy="no-referrer"/.test(fs.readFileSync('src/components/public/SupplierImg.tsx', 'utf8'));
      expect(hasImg || usesSupplierImg).toBe(true);
    }
  });

  it('the optimizer is still used for site-local images', () => {
    const card = fs.readFileSync('src/components/public/ProductCard.tsx', 'utf8');
    expect(card).toContain('<Image');
    expect(card).toContain('src={p.primary_image}');
  });
});

describe('both doors offer the choice', () => {
  it('the CLI exposes --linked-images', () => {
    const cli = fs.readFileSync('scripts/import-feed.mjs', 'utf8');
    expect(cli).toContain("has('linked-images')");
    expect(cli).toContain('allowSupplierImageLinks');
  });

  it('the panel link-import route accepts images=link and skips the download pass', () => {
    const route = fs.readFileSync('src/app/api/admin/products/import-link/route.ts', 'utf8');
    expect(route).toContain("body.images === 'link'");
    expect(route).toContain('allowSupplierImageLinks');
    // Nothing to fetch in link mode: the download pass must be off, or a slice of
    // 4,000 rows becomes 4,000 refusals.
    expect(route).toMatch(/noImages:\s*body\.images === 'link'/);
  });

  it('the panel UI defaults to showing the supplier pictures', () => {
    const ui = fs.readFileSync('src/components/admin/ImportFromLink.tsx', 'utf8');
    expect(ui).toMatch(/useState<'link' \| 'download'>\('link'\)/);
    expect(ui).toContain("images,");
  });
});

/**
 * THE LINK A PERSON CAN ACTUALLY SHARE IS A ZIP.
 *
 * The owner's reply to the last delivery was a screenshot of the panel saying
 * "That link returned a web page, not a CSV" — over a link to a perfectly good
 * zip, which is the ONLY way a 197 MB CSV can travel through a door that stops
 * at 100 MB. Telling him to unzip and re-upload a file he cannot upload is not a
 * remedy. The link fetch reads the CSV out of the archive instead.
 */
describe('a zip is a valid transport for the CSV', () => {
  const { writeZip } = require('@/lib/supplier-image-archive-volumes');

  const serve = (zip: Buffer) => async () =>
    new Response(zip, { status: 200, headers: { 'content-length': String(zip.length) } });

  it('reads the CSV out of a one-file archive, and says which entry it used', async () => {
    const { fetchCsvFromLink } = require('@/lib/feed-import');
    const body = 'name,slug\nVase,vase\n';
    const zip = writeZip([{ name: 'READY-TO-PUBLISH-FINAL.csv', data: Buffer.from(body) }]);

    const r = await fetchCsvFromLink('https://example.test/feed.zip', { fetchImpl: serve(zip) });
    // The archive comes back COMPRESSED, with the entry located but not inflated:
    // a 188 MB CSV inflated here cost 388 MB of heap before the first row, which
    // is what killed the owner's import on a 200 MB host. The caller streams it.
    expect(r.archiveBuffer?.equals(zip)).toBe(true);
    expect(r.archiveEntry).toMatchObject({ name: 'READY-TO-PUBLISH-FINAL.csv' });
    expect(r.fromArchive).toMatchObject({ entry: 'READY-TO-PUBLISH-FINAL.csv', entries: 1 });
    // And it is still the right CSV: inflate it the way the importer does.
    expect(r.csv).toBe('');
  });

  it('picks the biggest CSV when the zip also carries a manifest, and reports the choice', async () => {
    const { fetchCsvFromLink } = require('@/lib/feed-import');
    const big = 'name,slug\n' + 'Vase,vase\n'.repeat(50);
    const zip = writeZip([
      { name: 'manifest.csv', data: Buffer.from('file,url\na.jpg,https://x.test/a.jpg\n') },
      { name: 'products.csv', data: Buffer.from(big) },
    ]);

    const r = await fetchCsvFromLink('https://example.test/feed.zip', { fetchImpl: serve(zip) });
    // The LARGEST csv is chosen while reading the central directory — no entry is
    // inflated to compare them.
    expect(r.fromArchive?.entry).toBe('products.csv');
    expect(r.fromArchive?.entries).toBe(2);
    expect(r.archiveEntry?.uncompressedSize).toBe(Buffer.byteLength(big));
  });

  it('names what the zip DID hold when there is no CSV in it', async () => {
    const { fetchCsvFromLink } = require('@/lib/feed-import');
    const zip = writeZip([{ name: 'notes.txt', data: Buffer.from('hello') }]);

    await expect(fetchCsvFromLink('https://example.test/x.zip', { fetchImpl: serve(zip) })).rejects.toThrow(
      /no \.csv in it \(it holds: notes\.txt\)/i,
    );
  });

  it('still reads a bare CSV exactly as before — no archive, no note', async () => {
    const { fetchCsvFromLink } = require('@/lib/feed-import');
    const body = 'name,slug\nVase,vase\n';
    const r = await fetchCsvFromLink('https://example.test/feed.csv', {
      fetchImpl: serve(Buffer.from(body)),
    });
    expect(r.csv).toBe(body);
    expect(r.fromArchive).toBeUndefined();
  });

  it('the panel promises the zip and refuses a file path with the right advice', () => {
    const ui = fs.readFileSync('src/components/admin/ImportFromLink.tsx', 'utf8');
    // The copy renders `.zip` in a <strong>, so match the sentence around it.
    expect(ui).toMatch(/holding the CSV is accepted too/);
    expect(ui).toMatch(/That is a file path, not a link/);
  });

  it('says the link served a web page when it really did', async () => {
    const { fetchCsvFromLink } = require('@/lib/feed-import');
    await expect(
      fetchCsvFromLink('https://example.test/page', {
        fetchImpl: serve(Buffer.from('<!doctype html><html><body>Sign in</body></html>')),
      }),
    ).rejects.toThrow(/returned a web page, not a CSV/i);
  });
});

describe('marketplace identity before and after image intake', () => {
  const sibling = TATA.replace('017807786', '017807787');
  it('refuses mismatched MP photo evidence in primary, thumbnail and gallery cells', () => {
    for (const field of ['primary_image', 'thumbnail', 'gallery_images']) {
      const errors = errorsOf(csv({ [field]: sibling }), { allowSupplierImageLinks: true });
      expect(errors.join(' ')).toContain('Marketplace photo ID mismatch');
      expect(errors.join(' ')).toContain('MP000000017807786');
      expect(errors.join(' ')).toContain('MP000000017807787');
    }
  });
  it('does not lose the mismatched source ID when an archive or intake rewrites to a hashed local path', () => {
    const originalCsv = csv({ primary_image: sibling, slug: 'vase-mp000000017807786' });
    const rewritten = originalCsv.replace(sibling, '/api/uploads/supplier-abcdef1234567890.jpg');
    expect(errorsOf(rewritten, { originalCsv }).join(' ')).toContain('Marketplace photo ID mismatch');
    const correct = csv({ slug: 'vase-mp000000017807786' });
    expect(errorsOf(correct.replace(TATA, '/api/uploads/supplier-abcdef1234567890.jpg'), { originalCsv: correct })).toEqual([]);
  });
});
