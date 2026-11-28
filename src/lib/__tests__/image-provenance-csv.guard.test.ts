/**
 * TASK 9 — the provenance + alt spreadsheet.
 *
 * Three ways this export could be worse than useless:
 *   1. It could launder a bad source. "scraped-from-the-listing" must land as
 *      UNVERIFIED, using the SAME validator the write paths use — not a second
 *      implementation that drifts.
 *   2. It could hid that an alt is generic. The page emits `image_alt || name`;
 *      a review sheet that shows the name without saying "this is a fallback"
 *      makes 18 identical alts look authored.
 *   3. It could execute in a spreadsheet. Product names are human text; a cell
 *      starting `=` is a formula.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';

jest.mock('uuid', () => ({ v4: () => `u-${Math.random().toString(36).slice(2)}` }));

function setup() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-prov-')), 'alaya.db');
  process.env.DATABASE_PATH = file;
  process.env.AUTH_SECRET = 'test-secret-value-0123456789abcdef';
  process.env.NODE_ENV = 'test';
  process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';
  jest.resetModules();
  require('@/lib/db-path').resetDbLocationCache?.();
  const db = require('@/lib/db').default();
  require('@/lib/schema').initializeDatabase();
  const lib = require('@/lib/image-provenance-csv');
  return { db, lib };
}

function addProduct(db: any, opts: { id?: string; slug: string; name: string; image?: string; alt?: string | null; source?: string; gallery?: string[] }) {
  db.prepare(
    `INSERT INTO products (id, name, slug, status, primary_image, gallery_images, image_alt, image_source)
     VALUES (?, ?, ?, 'published', ?, ?, ?, ?)`,
  ).run(
    opts.id ?? `p-${opts.slug}`,
    opts.name,
    opts.slug,
    opts.image ?? '',
    JSON.stringify(opts.gallery ?? []),
    opts.alt ?? '',
    opts.source ?? '',
  );
}

describe('image provenance CSV (TASK 9)', () => {
  it('marks junk sources UNVERIFIED and lawful sources by their normalised value', () => {
    const { db, lib } = setup();
    addProduct(db, { slug: 'a', name: 'Aesop Hand Balm', image: '/images/a.jpg', source: 'owner-photographed' });
    addProduct(db, { slug: 'b', name: 'Muji Tumbler', image: '/images/b.jpg', source: 'scraped-from-the-listing' });
    addProduct(db, { slug: 'c', name: 'Away Bag', image: '/images/c.jpg', source: 'supplier-permissioned' });

    const rows = lib.buildProvenanceRows();
    const bySlug = new Map(rows.map((r: any) => [r.productSlug, r]));
    expect((bySlug.get('a') as any).provenance).toBe('owner-photographed');
    expect((bySlug.get('b') as any).provenance).toBe('UNVERIFIED');
    expect((bySlug.get('c') as any).provenance).toBe('supplier-permissioned');
    // The raw claim is preserved for the owner to see what was rejected.
    expect((bySlug.get('b') as any).sourceRaw).toBe('scraped-from-the-listing');
  });

  it('says when an alt is only the product name', () => {
    const { db, lib } = setup();
    addProduct(db, { slug: 'authored', name: 'Kenhao 67W Charger', image: '/images/k.jpg', alt: 'Black 67W GaN charger with folded pins' });
    addProduct(db, { slug: 'generic', name: 'Kenhao 67W Charger', image: '/images/k2.jpg', alt: null });
    addProduct(db, { slug: 'nothing', name: '', image: '/images/n.jpg', alt: null });

    const rows = lib.buildProvenanceRows();
    const bySlug = new Map(rows.map((r: any) => [r.productSlug, r]));
    expect((bySlug.get('authored') as any).altOrigin).toBe('authored');
    expect((bySlug.get('generic') as any).altOrigin).toBe('product-name fallback');
    expect((bySlug.get('generic') as any).alt).toBe('Kenhao 67W Charger');
    expect((bySlug.get('nothing') as any).altOrigin).toBe('empty');
  });

  it('expands gallery images and skips empty image slots', () => {
    const { db, lib } = setup();
    addProduct(db, { slug: 'g', name: 'Le Creuset Mug', image: '/images/main.jpg', gallery: ['/images/g1.jpg', '/images/g2.jpg'] });
    addProduct(db, { slug: 'empty', name: 'No Photo Yet' });

    const rows = lib.buildProvenanceRows();
    expect(rows.filter((r: any) => r.productSlug === 'g')).toHaveLength(3);
    expect(rows.filter((r: any) => r.productSlug === 'empty')).toHaveLength(0);
  });

  it('defuses spreadsheet formulas in every cell', () => {
    const { db, lib } = setup();
    addProduct(db, { slug: '=cmd|x', name: '=SUM(A1:A9)', image: '/images/x.jpg', alt: '@danger' });

    const csv = lib.buildProvenanceCsv().csv;
    // No line may start a cell with a bare formula character.
    const cells = csv.split('\n').flatMap((line) => line.split(','));
    expect(cells.filter((c) => /^[=@]/.test(c))).toEqual([]);
    expect(csv).toContain("'=SUM(A1:A9)");
    expect(csv).toContain("'@danger");
    expect(csv).toContain("'=cmd|x");
    expect(lib.csvCell('  =1+1')).toBe("'  =1+1");
  });

  it('never probes outside configured roots through traversal or symlinks', () => {
    const { lib } = setup();
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-provenance-root-'));
    const mediaRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-provenance-media-'));
    const outsideRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'alaya-provenance-outside-'));
    try {
      fs.mkdirSync(path.join(root, 'uploads'), { recursive: true });
      fs.writeFileSync(path.join(root, 'uploads', 'owned.jpg'), 'inside');
      fs.writeFileSync(path.join(mediaRoot, 'owned.jpg'), 'persistent upload');
      const outside = path.join(outsideRoot, 'outside.jpg');
      fs.writeFileSync(outside, 'outside');
      fs.symlinkSync(outside, path.join(root, 'uploads', 'linked.jpg'), 'file');
      fs.symlinkSync(outside, path.join(mediaRoot, 'linked.jpg'), 'file');

      expect(lib.fileState('/uploads/owned.jpg', [root])).toBe('yes');
      expect(lib.fileState('/../../etc/passwd', [root])).toBe('no');
      expect(lib.fileState('/uploads/linked.jpg', [root])).toBe('no');
      expect(lib.fileState('/api/uploads/owned.jpg', [root], mediaRoot)).toBe('yes');
      expect(lib.fileState('/api/uploads/linked.jpg', [root], mediaRoot)).toBe('no');
      expect(lib.fileState('/api/uploads/../../etc/passwd', [root], mediaRoot)).toBe('no');
      expect(lib.fileState('https://example.com/photo.jpg', [root])).toBe('remote');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(mediaRoot, { recursive: true, force: true });
      fs.rmSync(outsideRoot, { recursive: true, force: true });
    }
  });

  it('quotes and escapes commas and quotes', () => {
    const { db, lib } = setup();
    addProduct(db, { slug: 'q', name: 'Bag, "Carry-On", Black', image: '/images/q.jpg' });
    const csv = lib.buildProvenanceCsv().csv;
    expect(csv).toContain('"Bag, ""Carry-On"", Black"');
    // Every data line has the same number of columns as the header.
    const lines = csv.trim().split('\n');
    const headerCount = lines[0].split(',').length;
    expect(headerCount).toBe(9);
    expect(lines).toHaveLength(2);
  });

  it('reports whether a local file actually exists, and treats remote URLs as remote', () => {
    const { db, lib } = setup();
    addProduct(db, { slug: 'local', name: 'Local', image: '/images/definitely-missing-file.jpg' });
    addProduct(db, { slug: 'remote', name: 'Remote', image: 'https://m.media-amazon.com/images/I/x.jpg' });

    const rows = lib.buildProvenanceRows();
    const bySlug = new Map(rows.map((r: any) => [r.productSlug, r]));
    expect((bySlug.get('local') as any).filePresent).toBe('no');
    expect((bySlug.get('remote') as any).filePresent).toBe('remote');
  });

  it('counts the three review numbers the owner sorts by', () => {
    const { db, lib } = setup();
    addProduct(db, { slug: 'u1', name: 'One', image: '/images/u1.jpg' });
    addProduct(db, { slug: 'u2', name: 'Two', image: '/images/u2.jpg', source: 'owner-generated' });
    addProduct(db, { slug: 'u3', name: 'Three', image: '/images/u3.jpg', alt: 'Real alt' });

    const summary = lib.buildProvenanceCsv();
    expect(summary.rows).toBe(3);
    expect(summary.unverified).toBe(2);
    expect(summary.altFallbacks).toBe(2);
    expect(summary.missingFiles).toBe(3);
    expect(summary.error).toBeUndefined();
  });

  it('includes media rows with their recorded source', () => {
    const { db, lib } = setup();
    db.prepare(
      `INSERT INTO media (id, filename, original_name, mime_type, url, alt_text, source) VALUES ('m1','f.jpg','Original.jpg','image/jpeg','/uploads/f.jpg','A real description','owner-photographed')`,
    ).run();
    const row = lib.buildProvenanceRows().find((r: any) => r.section === 'media');
    expect(row).toMatchObject({ provenance: 'owner-photographed', altOrigin: 'authored', image: '/uploads/f.jpg' });
  });

  it('the route is admin-gated and sets a download filename', () => {
    const route = fs.readFileSync(path.join(process.cwd(), 'src/app/api/admin/image-provenance/route.ts'), 'utf8');
    expect(route).toContain('getAuthUser');
    expect(route).toContain('!user.permissions.all');
    // The actual authentication call, not merely its import, must run before data is read.
    expect(route.indexOf('await getAuthUser()')).toBeLessThan(route.indexOf('const result = buildProvenanceCsv()'));
    expect(route).toContain('401');
    expect(route).toContain('Content-Disposition');
    expect(route).toContain('no-store');

    const media = fs.readFileSync(path.join(process.cwd(), 'src/app/admin/media/page.tsx'), 'utf8');
    expect(media).toContain('/api/admin/image-provenance?download=1');
  });
});
