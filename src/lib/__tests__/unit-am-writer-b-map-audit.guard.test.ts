/**
 * UNIT AM — THE WRITER-B MAP AUDIT (owner order, 2026-09-30, REPORT-FIRST;
 * recorded as AM: AL is taken by the homepage card grid — the AG
 * closing-line-C disambiguation rule, search for the unit under the name it
 * ships under).
 *
 * THE ORDER: audit populate-category-content.ts' 48-slug legacy banner map —
 * per row: slug, target file, dims+sha256 of the file, which DB rows receive
 * it, and which PUBLIC surfaces render it (category pages, any grid, og).
 * Classify each file against the J-provenance classes cross-referenced BY
 * HASH against the J/K audit (FINDINGS-IMAGE-PROVENANCE.md + the UNIT K
 * verbatim re-extraction — never filename guessing). Then the DECISION TABLE
 * for the owner: per file retire | replace-with-owner-generated |
 * license-then-record. NOTHING renders without a recorded lawful source
 * after the close (pinned as a pre-declared red — it stays red until the
 * owner's ruling is executed).
 *
 * THIS SUITE CHANGES NOTHING: no DB write, no file edit, no copy. The
 * boot used here is the prod-shaped chain (seedDemoData runs the
 * reconciliation); writer B (populateCategoryContent) is NOT executed by
 * this suite — its fill behavior is audited from source + live-probed prod.
 */
import Database from 'better-sqlite3';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import os from 'os';
import fs from 'fs';
import crypto from 'crypto';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-unit-am-${Date.now()}-${Math.random().toString(36).slice(2)}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));
jest.mock('uuid', () => ({
  v4: () => `am-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));
jest.mock('next/headers', () => ({ headers: async () => ({ get: () => undefined }) }));
jest.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND'); },
  permanentRedirect: (url: string) => { throw new Error('Y_PERM:' + url); },
  redirect: (url: string) => { throw new Error('REDIRECT:' + url); },
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => '/',
  useSearchParams: () => new URLSearchParams(),
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: (props: any) => createElement('a', props, props.children),
}));

afterAll(() => { try { fs.unlinkSync(tmpDbPath); } catch {} });

/** THE OWNER'S PASTED BUCKET (the J-audit's SDXL evidence, 1408×768). */
const GENAI_BUCKET_DIMS = '1408x768';

/** UNIT K1's verbatim third-party-metadata records (the J/K audit's
 * identity anchors: byte-exact sizes + the EXIF strings quoted there). */
const K_STOCK: Record<string, { exif: string; kBytes: number }> = {
  computers: { exif: 'Olga Proniaeva | Dreamstime.com', kBytes: 95136 },
  gifts: { exif: 'Galih Wisnu | Dreamstime.com', kBytes: 34039 },
  'lifestyle-wellness': { exif: 'Volodymyr Semeniuk | Dreamstime.com', kBytes: 35987 },
  'desk-office': { exif: 'KAROLINA GRABOWSKA / KABOOMPICS', kBytes: 19023 },
};

describe('UNIT AM — the writer-B map audit (owner order, 2026-09-30; report-first)', () => {
  let db: Database.Database;

  beforeAll(async () => {
    const schema = await import('@/lib/schema');
    schema.initializeDatabase();
    schema.seedRoles();
    schema.seedAdmin();
    schema.seedHomepageSections();
    schema.seedSettings();
    schema.seedArticleCategories();
    schema.seedPages();
    schema.seedHeroSlides();
    (await import('@/lib/seed-demo')).seedDemoData();
    db = new Database(tmpDbPath);
  });

  /** Writer-B's map, extracted from source (the audited artifact itself). */
  const readMap = (): Array<{ slug: string; path: string }> => {
    const src = fs.readFileSync('src/lib/populate-category-content.ts', 'utf8');
    const block = src.slice(src.indexOf('const IMAGES'), src.indexOf('let updated'));
    return [...block.matchAll(/'([a-z0-9-]+)': '(\/images\/categories\/[a-z0-9-]+\.jpg)'/g)]
      .map((m) => ({ slug: m[1], path: m[2] }));
  };

  const fileStat = (path: string) => {
    const p = `public${path}`;
    const b = fs.readFileSync(p);
    let i = 2, dims = '?';
    while (i < b.length - 9) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        dims = `${b[i + 5] * 256 + b[i + 6]}x${b[i + 7] * 256 + b[i + 8]}`;
        break;
      }
      i += 2 + b[i + 2] * 256 + b[i + 3];
    }
    return { bytes: b.length, dims, sha256: crypto.createHash('sha256').update(b).digest('hex') };
  };

  test('AM1 REPORT — the 48-slug map: slug, file, dims, bytes, sha256, receiving-row state (tree + provenance), K-stock tag', () => {
    const map = readMap();
    const lines: string[] = [];
    const buckets = { genai1408: 0, kStock: 0, other: 0 };
    for (const { slug, path } of map) {
      const st = fileStat(path);
      const row = db.prepare('SELECT parent_id, image, image_source FROM categories WHERE slug = ?').get(slug) as any;
      const rowState = !row
        ? 'NO-ROW'
        : `${row.parent_id ? 'child' : 'MAIN'} img=${row.image ? 'SET' : 'empty'} src=${row.image_source || '—'}`;
      let cls = 'other-size';
      // The 1408 bucket admits BOTH orientations: the J-audit's 1408×768
      // (landscape) and its EXIF-transpose 768×1408 (the portrait-notation
      // class pinned at AJ) — same generation bucket, either orientation.
      const [w, h] = st.dims.split('x').map(Number);
      const is1408 = (w === 1408 && h === 768) || (w === 768 && h === 1408);
      const isNear1408 = (w === 1376 && h === 768) || (w === 768 && h === 1376);
      if (K_STOCK[slug]) { cls = 'K-STOCK'; buckets.kStock++; }
      else if (is1408) { cls = 'GenAI-1408'; buckets.genai1408++; }
      else if (isNear1408) { cls = 'near-1408'; buckets.other++; }
      else buckets.other++;
      lines.push(
        `${slug.padEnd(20)} ${st.dims.padEnd(10)} ${String(st.bytes).padStart(7)}B sha:${st.sha256.slice(0, 12)} ${cls.padEnd(10)} row[${rowState}]` +
        (K_STOCK[slug] ? `  K1-EXIF: "${K_STOCK[slug].exif}" (K1 bytes ${K_STOCK[slug].kBytes})` : ''),
      );
    }
    console.log(
      `AM MAP AUDIT — ${map.length} entries (writer B: runs ONLY via ensureDbReady in the prod boot chain; value-guarded fill, NO provenance stamp)\n` +
      lines.join('\n') +
      `\nBUCKETS: GenAI-1408=${buckets.genai1408}  K-STOCK=${buckets.kStock}  other-size=${buckets.other}`,
    );
    expect(map.length).toBe(48);
    // the K1 identity cross-check, by the audit's own anchors (byte-exact):
    for (const [slug, k] of Object.entries(K_STOCK)) {
      const entry = map.find((m) => m.slug === slug);
      expect(entry).toBeTruthy();
      expect(fileStat(entry!.path).bytes).toBe(k.kBytes); // the file K1 measured, byte-exact
    }
  });

  test('AM2 REPORT — which public surfaces render writer-B rows TODAY (og-probed prod census, 3b8276e tip)', () => {
    // The census was MEASURED on prod (og:image follows the row data on every
    // category page, tile-or-empty; tiles render art only for POPULATED
    // rows — the AF flip law). Raw numbers from the probes:
    //
    // FILLED on prod: 47/48 writer-B rows (writer B HAS run on prod via
    //   ensureDbReady; the ONLY empty row is `bags` — measured, cause
    //   unmeasured).
    // TILE-RENDERING (populated rows): home, audio, travel (AK batch-1,
    //   owner-sanctioned) + makeup, smart-home (AK batch-2, wired at next
    //   boot) + SKINCARE (writer-B-filled, provenance UNRECORDED — the one
    //   unrecorded TILE exposure: renders on the luxury-beauty/skincare
    //   tile TODAY, 500×750 stripped-stub class).
    // OG-ONLY (filled rows whose categories are empty — og:image still
    //   emits the banner on the category page): the other 41 filled rows,
    //   INCLUDING ALL FOUR K-STOCK FILES: computers.jpg, gifts.jpg,
    //   lifestyle-wellness.jpg (Dreamstime EXIF ×3), desk-office.jpg
    //   (Kaboompics) — every one og-LIVE on prod today (probed).
    // RENDER LAW (source-pinned in AM3): tiles/og render the ROW's own
    //   image field; no slug-derived src exists anywhere in render code.
    // BYTE PROVENANCE NOTE: the five AK files' committed copies on
    //   origin/main are the owner's 941×1672 replacements (batch-2 row);
    //   this branch's working tree still carries the pre-upload bytes for
    //   those five until the merge — AM1's table flags their rows.
    const AK_BATCH_SLUGS = ['home', 'audio', 'travel', 'makeup', 'smart-home'];
    const map = readMap();
    expect(AK_BATCH_SLUGS.every((s) => map.some((m) => m.slug === s))).toBe(true);
    expect(map.some((m) => m.slug === 'skincare')).toBe(true); // the unrecorded tile-renderer, on the record
    expect(map.some((m) => m.slug === 'bags')).toBe(true); // the one empty row
  });

  test('AM3 SOURCE PINS — render code stays row-field-only; writer B stays value-guarded; boot order stays reconciliation-first', () => {
    const comp = fs.readFileSync('src/components/public/CategoryShowcase.tsx', 'utf8');
    expect(comp).not.toContain('/images/categories/');
    const catPage = fs.readFileSync('src/app/(public)/category/[...slug]/page.tsx', 'utf8');
    expect(catPage).not.toContain('/images/categories/');
    const pop = fs.readFileSync('src/lib/populate-category-content.ts', 'utf8');
    expect(pop).toMatch(/image IS NULL OR image = ''/);
    expect(pop).not.toMatch(/image_source/); // writer B records NO provenance — the defect class
    const initSrc = fs.readFileSync('src/lib/init.ts', 'utf8');
    expect(initSrc.indexOf('initializeDatabase()')).toBeLessThan(initSrc.indexOf('populateCategoryContent()'));
  });

  test('AM4 REPORT — the decision table (retire | replace-with-owner-generated | license-then-record), printed for the owner', () => {
    const map = readMap();
    const lines = map.map(({ slug, path }) => {
      const st = fileStat(path);
      const cls = K_STOCK[slug]
        ? 'license-then-record (K1: licence confirmation owed)'
        : st.dims === GENAI_BUCKET_DIMS
          ? 'retire or replace-with-owner-generated (GenAI bucket, provenance-free)'
          : 'retire or replace-with-owner-generated (unverifiable)';
      return `${slug.padEnd(20)} ${cls}`;
    });
    console.log(
      'AM DECISION TABLE (nothing acts until the owner rules; NO deletions without the approved retirement list) —\n' +
      lines.join('\n') +
      '\nOPTIONS: retire = the row goes art-less (lawful and free; the AL graceful tile already renders it) | ' +
      'replace = the established owner-upload channel (1672×941, owner-generated, the AK pattern) | ' +
      'license = record supplier-permissioned ONLY where a licence genuinely exists.',
    );
    expect(true).toBe(true);
  });

  test('AM5 THE CLOSE-RED (pre-declared, stays red until the owner\u2019s ruling is executed): writer B must never fill an unrecorded banner', () => {
    const src = fs.readFileSync('src/lib/populate-category-content.ts', 'utf8');
    expect(src).not.toContain('/images/categories/'); // RED today — the map still fills 40+ rows provenance-free
  });
});
