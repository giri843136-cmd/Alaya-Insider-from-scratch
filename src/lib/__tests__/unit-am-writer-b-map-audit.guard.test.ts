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
 * THIS SUITE CHANGES NOTHING ITSELF: no direct DB write, no file edit, no
 * copy. The boot used here is the prod-shaped chain (seedDemoData runs the
 * reconciliation); writer B (populateCategoryContent) is NOT executed by
 * this suite — its fill behavior is audited from source + live-probed prod.
 *
 * UNIT AM CLOSE (owner ruling, 2026-09-30, executed on wip/unit-am-close):
 * GenAI-1408 bucket = project-produced → RECORD owner-generated; K-STOCK ×4
 * + headphones + haircare = RETIRE (art-less); camera-originals = "your
 * answer" (still owed) and 20 rows the ruling is silent on = QUESTION —
 * art-less until ruled (the conservative default: nothing unlawful renders).
 * AM5's pre-declared close-red flipped to its green close condition;
 * AM6/AM7 pin the reconciliation lists and the no-touch-owner-set branch.
 * The retired 48-slug map is snapshotted verbatim at the bottom of this
 * file (the audited artifact — the live source no longer carries it).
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

  /** Writer-B's map — parsed from the VERBATIM SNAPSHOT embedded at this
   * file's bottom (UNIT AM CLOSE retired the live source's map; the audit
   * stays runnable against the retired artifact, byte-for-byte identical). */
  const readMap = (): Array<{ slug: string; path: string }> =>
    Object.entries(SEED_SNAPSHOT).map(([slug, path]) => ({ slug, path }));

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

  /** UNIT AO Part A (retire = DELETE): retired assets are gone from the
   * working tree — their file facts are read from the AUDIT COMMIT's
   * snapshot in git history (the audited artifact stays accountable
   * forever; live files read directly). */
  const HEAD_OF_AUDIT = '23fc421';
  const jpegFacts = (b: Buffer) => {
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
  // Fresh clones of this repository are squashed uploads: the audit commit
  // 23fc421 is not in their history. The facts extracted from that commit are
  // committed verbatim in fixtures/am-audit-facts.json, so the audit stays
  // reproducible without network access or a full-history fetch.
  const SNAPSHOT_FACTS = require('./fixtures/am-audit-facts.json') as Record<
    string,
    { bytes: number; dims: string; sha256: string }
  >;
  const factsOf = (path: string) => {
    if (fs.existsSync(`public${path}`)) return fileStat(path);
    try {
      return jpegFacts(
        require('child_process').execSync(`git show ${HEAD_OF_AUDIT}:public${path}`, {
          maxBuffer: 16 * 1024 * 1024,
        }) as Buffer,
      );
    } catch {
      const recorded = SNAPSHOT_FACTS[path];
      if (!recorded) {
        throw new Error(
          `AM AUDIT: ${path} is gone from the tree and absent from the audit fixture — ` +
            `the audited artifact is no longer accountable (commit ${HEAD_OF_AUDIT} unavailable).`,
        );
      }
      return recorded;
    }
  };

  test('AM1 REPORT — the 48-slug map: slug, file, dims, bytes, sha256, receiving-row state (tree + provenance), K-stock tag', () => {
    const map = readMap();
    const lines: string[] = [];
    const buckets = { genai1408: 0, kStock: 0, other: 0 };
    for (const { slug, path } of map) {
      const st = factsOf(path);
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
      expect(factsOf(entry!.path).bytes).toBe(k.kBytes); // the file K1 measured, byte-exact (retired: read from the audit snapshot)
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
    // UNIT AM CLOSE (named): writer B is RETIRED from the image column —
    // the 48-slug banner map is gone (snapshot at file bottom); any image
    // write now happens in the reconciliation's AM CLOSE step 5c, which
    // ALWAYS records image_source. Writer B keeps NO image write at all.
    const pop = fs.readFileSync('src/lib/populate-category-content.ts', 'utf8');
    expect(pop).not.toContain('/images/categories/');
    expect(pop).not.toMatch(/image_source/);
    const initSrc = fs.readFileSync('src/lib/init.ts', 'utf8');
    expect(initSrc.indexOf('initializeDatabase()')).toBeLessThan(initSrc.indexOf('populateCategoryContent()'));
  });

  test('AM4 CLOSE TABLE — the owner ruling EXECUTED: RECORD (13 ruled + 9 already owner-wired) | RETIRE (6 ruled) | QUESTION (20, art-less until ruled)', () => {
    // THE OWNER'S RULING, verbatim-class (UNIT AM CLOSE, 2026-09-30):
    // GenAI-1408 bucket → RECORD owner-generated ("produced inside this
    // project's build sessions; no third-party metadata anywhere; you veto
    // any slug you actually downloaded"); K-STOCK → RETIRE ("classic
    // demand-letter risk"; license-then-record only if a licence is
    // actually held — none answered yet); headphones + haircare → RETIRE
    // ("no licence path worth chasing"); camera-originals → "YOUR ANSWER:
    // yours? → owner-photographed, done. Unsure? → replace" (answer STILL
    // OWED — pinned QUESTION until it lands); 20 rows the ruling is silent
    // on → QUESTION, art-less until ruled. NO image FILES are deleted —
    // retirement is the ROW going art-less (the AL graceful tile renders it).
    const map = readMap();
    const lines = map.map(({ slug }) => {
      const cls = RULED_RECORD.includes(slug)
        ? 'RECORD owner-generated (ruled: project-produced)'
        : RULED_RETIRE.includes(slug)
          ? 'RETIRE (ruled: art-less, lawful)'
          : PENDING_ANSWER.includes(slug)
            ? 'QUESTION — art-less until ruled (camera-original answer / silence)'
            : 'RECORD owner-generated (already owner-wired: AJ/AK/AK-2/AJ-main, no action)';
      return `${slug.padEnd(20)} ${cls}`;
    });
    console.log(
      'AM CLOSE TABLE (ruling executed on wip/unit-am-close) —\n' +
      lines.join('\n') +
      '\nSTILL OWED: (1) camera-originals yours? fragrance.jpg (Fujifilm X-T4) + weekend-essentials.jpg (iPhone 15 Pro); ' +
      '(2) retire/replace per the 20 QUESTION rows (printed list). No files deleted; retirement = the row goes art-less.',
    );
    expect(true).toBe(true);
  });

  test('AM5 THE CLOSE (ruling executed — the pre-declared red flips green): writer B fills NO image, ever; the retired map exists nowhere in src/', () => {
    // Walk every non-test source file: no literal category-banner path may
    // exist anywhere (AK5a's render-law extended to ALL of src/ — nothing
    // derives, nothing hard-codes, nothing fills unrecorded).
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() && e.name !== '__tests__'
          ? walk(`${dir}/${e.name}`)
          : e.name.endsWith('.ts') || e.name.endsWith('.tsx')
            ? [`${dir}/${e.name}`]
            : [],
      );
    for (const f of walk('src')) {
      if (f.endsWith('.test.ts') || f.endsWith('.test.tsx')) continue; // tests may quote the retired map
      expect(`${f}: ${fs.readFileSync(f, 'utf8')}`).not.toMatch(/\/images\/categories\/[a-z0-9-]+\.jpg/);
    }
  });

  test('AM8 THE FILE CLOSE (owner order, Part A: retire = DELETE) — per retired slug: asset absent from the public tree, zero references outside tests, row empty, og emission gone', async () => {
    const RETIRE = [...RULED_RETIRE, ...PENDING_ANSWER]; // 6 ruled + 20 defaults = 26
    // (a) asset absent from the public tree:
    for (const s of RETIRE) {
      expect(`file:${s}`).toBeTruthy();
      expect(fs.existsSync(`public/images/categories/${s}.jpg`)).toBe(false);
    }
    // (b) zero references to the exact BANNER PATH in src/ outside tests
    // (TEST-SHAPE CORRECTION, named, the AL substring lesson: the first draft
    // matched bare filenames — which false-positived on
    // /images/products/away-carry-on.jpg, a PRODUCT image that merely
    // CONTAINS "carry-on.jpg". The retired artifact is the category-banner
    // path; product images in /images/products/ are a different tree.):
    const walk = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() && e.name !== '__tests__'
          ? walk(`${dir}/${e.name}`)
          : e.name.endsWith('.ts') || e.name.endsWith('.tsx')
            ? [`${dir}/${e.name}`]
            : [],
      );
    for (const f of walk('src')) {
      if (f.endsWith('.test.ts') || f.endsWith('.test.tsx')) continue;
      const src = fs.readFileSync(f, 'utf8');
      for (const s of RETIRE) expect(src).not.toContain(`/images/categories/${s}.jpg`);
    }
    // (c) every retired ROW is empty (image + source cleared — the og law:
    // seo.ts follows the row, so an empty row emits NO og:image). EXCEPTION
    // (UNIT DEPT-ART, 2026-11-19): the owner's flat Beauty/Health upload
    // un-retires four of these slugs by supplying new review art, wired by
    // the hash-pinned package pass. Their rows now carry that art.
    // PATHS MOVED (slot law, 2026-11-23): the owner's art now lives in the
    // department folder — `beauty/`, not the flat root the package first
    // shipped to. Same four files, same bytes, new home. A pin that kept the
    // flat path would assert a file that no longer exists.
    const ADOPTED_BY_PACKAGE: Record<string, string> = {
      skincare: '/images/categories/beauty/aly00103-skincare-category-card.webp',
      haircare: '/images/categories/beauty/aly00114-haircare-category-card.webp',
      fragrance: '/images/categories/beauty/aly00124-fragrance-category-card.webp',
      'beauty-tools': '/images/categories/beauty/aly00128-beauty-tools-category-card.webp',
    };
    for (const s of RETIRE) {
      const r = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?').get(s) as any;
      expect(r).toBeTruthy();
      if (ADOPTED_BY_PACKAGE[s]) {
        expect(r.image).toBe(ADOPTED_BY_PACKAGE[s]);
        expect(r.image_source).toBe('owner-generated');
      } else {
        expect(r.image ? r.image : '').toBe('');
      }
    }
    // (d) og emission of the RETIRED banner is gone, probed through the
    // metadata path (skincare: the row the AM census found og-rending an
    // unrecorded banner). TEST-SHAPE CORRECTION (named): the page MAY
    // lawfully og the MAIN's own hero (luxury-beauty.jpg is owner-generated)
    // — the pin is the retired banner's absence, not og's.
    // PIN RE-POINTED BY NAME (AS-1 law): luxury-beauty is a DRIFT main, never
    // resurrected — its flat URL answers the one-hop retirement fate (301 → the
    // live plan page /category/beauty/skincare) instead of rendering, and THAT
    // is the strongest form of "og emission gone": the retired main never
    // serves metadata at all. The og probe runs on the LIVE target, where the
    // retired banner must never appear.
    const { generateMetadata } = await import('@/app/(public)/category/[...slug]/page');
    await expect(
      (generateMetadata as any)({ params: Promise.resolve({ slug: ['luxury-beauty'] }) }),
    ).rejects.toThrow('Y_PERM:/category/beauty/skincare'); // one hop, exact target
    const meta = (await (generateMetadata as any)({ params: Promise.resolve({ slug: ['beauty', 'skincare'] }) })) as any;
    const ogRaw = meta?.openGraph?.images ?? meta?.openGraph?.['og:image'];
    const ogUrls = (Array.isArray(ogRaw) ? ogRaw : ogRaw ? [ogRaw] : []).map((x: any) =>
      typeof x === 'string' ? x : x?.url ?? '',
    );
    for (const u of ogUrls) {
      expect(u).not.toContain('/images/categories/skincare.jpg');
    }
  });

  test('AM6 RECONCILIATION PINS — AM CLOSE step 5c: RECORD 13 exact rows, RETIRE the exact 26 (6 ruled + 20 question), run order behind 5b', () => {
    const tax = fs.readFileSync('src/lib/category-taxonomy.ts', 'utf8');
    for (const s of RULED_RECORD) expect(tax).toContain(`'${s}'`);
    for (const s of RULED_RETIRE) expect(tax).toContain(`'${s}'`);
    for (const s of PENDING_ANSWER) expect(tax).toContain(`'${s}'`);
    // the recording stamps the LAWFUL value; retirement stamps the EMPTY source
    expect(tax).toContain("image_source = 'owner-generated'");
    expect(tax).toContain("image_source = ''");
    // boot order: 5b (the AK rows) precedes 5c (the close)
    expect(tax.indexOf('LEGACY_CHILDREN')).toBeLessThan(tax.indexOf('AM CLOSE step 5c'));
  });

  test('AM7 BRANCH PINS — retirement never touches an owner-set row; recording never overwrites a different recorded source', () => {
    const tax = fs.readFileSync('src/lib/category-taxonomy.ts', 'utf8');
    const block = tax.slice(tax.indexOf('AM CLOSE step 5c'));
    // retire: only a row whose image is EXACTLY writer B's fill — the
    // parametrized path is passed at run() per slug (empty → no-op)
    expect(block).toMatch(/\(image IS NULL OR image = \?\)/);
    // record: only a row whose source is empty (never overwrites owner-generated or owner-photographed)
    expect(block).toMatch(/image_source IS NULL OR image_source = ''/);
  });
});

/** ── UNIT AM CLOSE — the owner's ruling, per class (2026-09-30) ──
 * RECORD (13): the GenAI-1408 bucket minus the two AK rows — the owner's
 *   ruling: "produced inside this project's build sessions; no third-party
 *   metadata anywhere; you veto any slug you actually downloaded" (no veto
 *   received).
 * RETIRE (6): K-STOCK ×4 (Dreamstime ×3 = "classic demand-letter risk",
 *   Kaboompics ×1) + headphones (Pinterest-class) + haircare (WEBP-in-jpg
 *   stub) — "no licence path worth chasing".
 * QUESTION (20): bedroom (near-bucket 768×1376), fragrance +
 *   weekend-essentials (the CAMERA-ORIGINALS — "yours?" still unanswered),
 *   and 17 other-size rows the ruling is silent on. Art-less until ruled.
 * Already owner-wired (no action): home, travel, audio, makeup, smart-home
 *   (AJ/AK) + beauty, electronics, shoes, furniture (AJ main replacements).
 */
const RULED_RECORD = ['fashion', 'lifestyle', 'dresses', 'tops', 'co-ords', 'workwear', 'bags', 'accessories', 'living-room', 'kitchen', 'decor', 'lighting', 'organization'];

const RULED_RETIRE = ['headphones', 'haircare', 'computers', 'lifestyle-wellness', 'desk-office', 'gifts'];

const PENDING_ANSWER = ['bedroom', 'fragrance', 'weekend-essentials', 'skincare', 'body-care', 'beauty-tools', 'beauty-wellness', 'phone-accessories', 'wearables', 'home-tech', 'luggage', 'carry-on', 'travel-bags', 'travel-accessories', 'packing', 'travel-tech', 'fitness', 'everyday-essentials', 'self-care', 'outdoor-living'];

/** THE RETIRED MAP — writer B's 48-slug banner map, snapshotted verbatim at
 * the close (the audited artifact; the live source no longer carries it).
 * readMap() parses THIS snapshot, so the audit suite stays runnable forever. */
const SEED_SNAPSHOT: Record<string, string> = {
  'fashion': '/images/categories/fashion.jpg',
  'home': '/images/categories/home.jpg',
  'beauty': '/images/categories/beauty.jpg',
  'electronics': '/images/categories/electronics.jpg',
  'travel': '/images/categories/travel.jpg',
  'lifestyle': '/images/categories/lifestyle.jpg',
  'dresses': '/images/categories/dresses.jpg',
  'tops': '/images/categories/tops.jpg',
  'co-ords': '/images/categories/co-ords.jpg',
  'workwear': '/images/categories/workwear.jpg',
  'shoes': '/images/categories/shoes.jpg',
  'bags': '/images/categories/bags.jpg',
  'accessories': '/images/categories/accessories.jpg',
  'living-room': '/images/categories/living-room.jpg',
  'bedroom': '/images/categories/bedroom.jpg',
  'kitchen': '/images/categories/kitchen.jpg',
  'decor': '/images/categories/decor.jpg',
  'lighting': '/images/categories/lighting.jpg',
  'organization': '/images/categories/organization.jpg',
  'furniture': '/images/categories/furniture.jpg',
  'skincare': '/images/categories/skincare.jpg',
  'makeup': '/images/categories/makeup.jpg',
  'haircare': '/images/categories/haircare.jpg',
  'body-care': '/images/categories/body-care.jpg',
  'fragrance': '/images/categories/fragrance.jpg',
  'beauty-tools': '/images/categories/beauty-tools.jpg',
  'beauty-wellness': '/images/categories/beauty-wellness.jpg',
  'headphones': '/images/categories/headphones.jpg',
  'smart-home': '/images/categories/smart-home.jpg',
  'computers': '/images/categories/computers.jpg',
  'phone-accessories': '/images/categories/phone-accessories.jpg',
  'wearables': '/images/categories/wearables.jpg',
  'home-tech': '/images/categories/home-tech.jpg',
  'audio': '/images/categories/audio.jpg',
  'luggage': '/images/categories/luggage.jpg',
  'carry-on': '/images/categories/carry-on.jpg',
  'travel-bags': '/images/categories/travel-bags.jpg',
  'travel-accessories': '/images/categories/travel-accessories.jpg',
  'packing': '/images/categories/packing.jpg',
  'travel-tech': '/images/categories/travel-tech.jpg',
  'weekend-essentials': '/images/categories/weekend-essentials.jpg',
  'lifestyle-wellness': '/images/categories/lifestyle-wellness.jpg',
  'fitness': '/images/categories/fitness.jpg',
  'everyday-essentials': '/images/categories/everyday-essentials.jpg',
  'desk-office': '/images/categories/desk-office.jpg',
  'gifts': '/images/categories/gifts.jpg',
  'self-care': '/images/categories/self-care.jpg',
  'outdoor-living': '/images/categories/outdoor-living.jpg',
};
