/**
 * UNIT R (owner ruling 2026-09-26, the P4 gap now ruled): claim governance
 * extends to PRODUCT DESCRIPTIONS — every emitted product string.
 *
 * OWNER'S LIVE EVIDENCE (P4 sweep): the product meta descriptions still carry
 * unevidenced claims — muji-aroma-diffuser "See our honest recommendation...",
 * aesop-resurrection-hand-wash "Our honest take on whether this luxury
 * essential is worth the price", bang-olufsen-beoplay-h95 "For those who want
 * the absolute best in wireless audio", beosound-a1 "One of the best-sounding
 * portable speakers at any price", beoplay-ex "The best-sounding true wireless
 * earbuds we have tested".
 *
 * THE RULE (owner): extend the SHARED gate, not a second implementation, to
 * every emitted product string: meta description, og:description, JSON-LD
 * description, the product page's visible short description, and any card or
 * rail text. Same five basis fields, same publish-time refusal naming the
 * missing fields, exactly as the article gate (UNIT P2) does.
 *
 * R3 (owner): "we have tested" is FIRST-PERSON and belongs to the strictest
 * tier — it must require test_period, test_method, reviewer_name AND
 * reviewer_date, NOT JUST A VERDICT. (Article-side precedent: the article
 * gate demands all FIVE incl. verdict; the product ruling names the FOUR.
 * The basis side is the same five fields; the strict tier asserts the four.)
 *
 * R4 (owner): the owner is rewriting the five flagged strings; until the
 * rewrites land, NO replacements are invented — the unspecified state renders
 * nothing, exactly as the article path does (UNIT P2: whole-sentence removal,
 * conditional render when empty). The before/after table for all 20 live
 * products is printed in-suite for the owner to approve the VISIBLE RESULT.
 *
 * EMISSION MAP (grep-verified 2026-09-26): /product/[slug] page.tsx emits
 * short_description as meta description + og:description (generateMetadata),
 * as the visible <p> under the h1, routes why_we_recommend into the visible
 * "Why We Recommend It" block, and buildProductSchema (src/lib/
 * product-schema.ts) emits short_description as the JSON-LD description.
 * ProductCard.tsx, products/page.tsx, collections, brands, homepage and the
 * search page render NO short_description (grep: empty) — card/rail text
 * carries none today; the public /api/products + /api/search JSON responses
 * include the raw field but JSON APIs are not rendered copy.
 */
import Database from 'better-sqlite3';
import os from 'os';
import { renderToStaticMarkup } from 'react-dom/server';

const SECRET = 'test-secret-value-0123456789abcdef';
const tmpDbPath = os.tmpdir() + `/alaya-product-desc-claims-${Date.now()}.db`;
process.env.AUTH_SECRET = SECRET;
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = tmpDbPath;
process.env.ADMIN_SEED_PASSWORD = 'test-admin-seed-password-123';

jest.mock('@/lib/init', () => ({ ensureDbReady: () => {} }));

jest.mock('uuid', () => ({
  v4: () => `u-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
}));

// In-process request context for getAuthUser(): per-test Authorization header
// (the admin publish-gate tests POST/PUT through the real routes).
const holder: { auth: string | null } = { auth: null };
jest.mock('next/headers', () => ({
  headers: jest.fn(async () => ({
    get: (k: string) => (k.toLowerCase() === 'authorization' ? holder.auth : null),
  })),
  cookies: jest.fn(async () => ({ get: () => undefined })),
}));

const CLAIM_RE =
  /(honest\s+recommendation|honest\s+take|honest\s+review|\breview\b|worth\s+the\s+price|absolute\s+best|\bbest-sounding|we\s+have\s+tested|we\s+recommend)/i;
const FIRST_PERSON_RE = /we\s+have\s+tested|we\s+tested/i;

/** Seed one published product with prod-shaped strings and an empty basis. */
function seedProduct(over: Record<string, unknown> = {}) {
  const db = new Database(tmpDbPath);
  db.prepare(
    `INSERT INTO products (id, name, slug, brand_id, category_id, status, current_price,
      short_description, seo_title, seo_description, why_we_recommend, buying_advice, pros, cons, best_for,
      primary_image, image_alt, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?, datetime('now'))`,
  ).run(
    over.id, over.name, over.slug, 'b-r', 'c-r', 'published', 100,
    over.short_description, over.seo_title ?? '', over.seo_description ?? '',
    over.why_we_recommend ?? '', over.buying_advice ?? '', '[]', '[]', '',
    over.primary_image ?? '/uploads/x.jpg', 'alt',
  );
  db.close();
}

beforeAll(async () => {
  const { initializeDatabase, seedRoles, seedAdmin } = await import('@/lib/schema');
  initializeDatabase();
  seedRoles();
  seedAdmin();
  const db = new Database(tmpDbPath);
  db.prepare("INSERT INTO brands (id, name, slug, description) VALUES ('b-r','R Brand','r-brand','b')").run();
  db.prepare("INSERT INTO categories (id, name, slug, parent_id, sort_order) VALUES ('c-r','R Cat','r-cat',NULL,1)").run();
  db.close();
});

describe('UNIT R: product descriptions are gated on the shared basis fields', () => {
  it('SCHEMA: products carry the five basis fields (test_period, test_method, reviewer_name, reviewer_date, verdict)', async () => {
    const db = new Database(tmpDbPath);
    const cols = db.prepare('PRAGMA table_info(products)').all().map((c: any) => c.name);
    db.close();
    const need = ['test_period', 'test_method', 'reviewer_name', 'reviewer_date', 'verdict'];
    const missing = need.filter((n) => !cols.includes(n));
    expect(
      missing.length === 0 ? '' :
      `PRODUCT BASIS FIELDS MISSING: ${missing.join(', ')} — UNIT R adds the same five fields the article gate (UNIT P2) uses. No basis, no claim.`,
    ).toBe('');
  });

  it('R-reuse: hasProductTestBasis is the article basis decision applied to product rows (one implementation)', async () => {
    const seo = await import('@/lib/seo');
    // The product gate reuses hasArticleTestBasis (the five-field check) — the
    // alias keeps call sites readable without duplicating the logic.
    expect(typeof seo.hasProductTestBasis).toBe('function');
    expect(seo.hasProductTestBasis({ test_period: 'x', test_method: 'y', reviewer_name: 'z', reviewer_date: 'd', verdict: 'v' })).toBe(true);
    expect(seo.hasProductTestBasis({ test_period: 'x', test_method: 'y', reviewer_name: 'z', reviewer_date: 'd', verdict: '' })).toBe(false);
  });

  it('R-gate: stripProductDescriptionClaims removes unsupported sentences from meta/short descriptions (whole-sentence, nothing invented)', async () => {
    const { stripProductDescriptionClaims } = await import('@/lib/seo');
    const cases: [string, string][] = [
      // The five prod claim sentences, verbatim:
      ['A beautifully minimal ultrasonic aroma diffuser that doubles as ambient lighting. See our honest recommendation and where to buy.',
       'A beautifully minimal ultrasonic aroma diffuser that doubles as ambient lighting.'],
      ['Gentle hand wash with orange, rosemary, and lavender. Our honest take on whether this luxury essential is worth the price.',
       'Gentle hand wash with orange, rosemary, and lavender.'],
      ['Premium wireless headphones with adaptive ANC. For those who want the absolute best in wireless audio.',
       'Premium wireless headphones with adaptive ANC.'],
      ['Portable Bluetooth speaker with true360 omnidirectional sound. One of the best-sounding portable speakers at any price.',
       'Portable Bluetooth speaker with true360 omnidirectional sound.'],
      ['Premium wireless earbuds with adaptive noise cancellation. The best-sounding true wireless earbuds we have tested.',
       'Premium wireless earbuds with adaptive noise cancellation.'],
      // Clean strings pass through untouched:
      ['Durable polycarbonate carry-on with interior compression. A practical, well-designed carry-on for frequent travelers.',
       'Durable polycarbonate carry-on with interior compression. A practical, well-designed carry-on for frequent travelers.'],
      ['Quiet ultrasonic humidifier in signature minimal white. Reliable, quiet, and visually unobtrusive home essential.',
       'Quiet ultrasonic humidifier in signature minimal white. Reliable, quiet, and visually unobtrusive home essential.'],
    ];
    const fails: string[] = [];
    for (const [before, want] of cases) {
      const { description, stripped } = stripProductDescriptionClaims(before);
      if (description !== want) fails.push(`"${before}" -> "${description}" (wanted "${want}")`);
      if (CLAIM_RE.test(description)) fails.push(`residue still claims: "${description}"`);
      if (want !== before && stripped.length === 0) fails.push(`"${before}" changed but reported nothing stripped`);
    }
    expect(fails.length === 0 ? '' : `PRODUCT DESCRIPTION STRIP GAPS: ${fails.join('; ')}`).toBe('');
  });

  it('R-judgment (as superseded by UNIT U1): judgment wording in a product description — superlatives ALWAYS strip; soft wording rides opinion basis', async () => {
    const { stripProductDescriptionClaims } = await import('@/lib/seo');
    // UNIT U1 (owner ruling): the superlative class NEVER emits on opinion
    // prose — "Simply the best choice for most people." now strips even with
    // judgmentBasis true (this test's original expectation was superseded;
    // recorded in the U ledger row).
    const bare = stripProductDescriptionClaims('A solid speaker. Simply the best choice for most people.', { judgmentBasis: false });
    expect(bare.description).toBe('A solid speaker.');
    expect(bare.stripped.length).toBe(1);
    const evenWithBasis = stripProductDescriptionClaims('A solid speaker. Simply the best choice for most people.', { judgmentBasis: true });
    expect(evenWithBasis.description).toBe('A solid speaker.');
    // The SOFT tier still stands ("worth it" keeps with opinion basis):
    const soft = stripProductDescriptionClaims('A solid speaker. It is worth it.', { judgmentBasis: true });
    expect(soft.description).toBe('A solid speaker. It is worth it.');
    // EXPERIENTIAL claims are always stripped regardless of tier (unless the
    // five basis fields are filled — the U display-mirrors-publish path):
    const always = stripProductDescriptionClaims('We tested this for months.', { judgmentBasis: true });
    expect(always.description).toBe('');
    const withBasis = stripProductDescriptionClaims('We tested this for months.', { judgmentBasis: true, testBasis: true });
    expect(withBasis.description).toBe('We tested this for months.');
  });

  it('R3: the first-person tier — "we have tested" requires test_period + test_method + reviewer_name + reviewer_date, NOT just a verdict', async () => {
    const { assertProductFirstPerson } = await import('@/lib/seo');
    const desc = 'Premium wireless earbuds with adaptive noise cancellation. The best-sounding true wireless earbuds we have tested.';
    const verdictOnly = assertProductFirstPerson({
      short_description: desc,
      test_period: '', test_method: '', reviewer_name: '', reviewer_date: '',
      verdict: 'worth the money',
    });
    expect(verdictOnly.ok).toBe(false);
    if (!verdictOnly.ok) {
      expect(verdictOnly.error).toMatch(/test_period/);
      expect(verdictOnly.error).toMatch(/test_method/);
      expect(verdictOnly.error).toMatch(/reviewer_name/);
      expect(verdictOnly.error).toMatch(/reviewer_date/);
      expect(verdictOnly.error).toMatch(/we have tested/i);
    }
    // Verdict ALONE does not satisfy the first-person tier (the ruling's core):
    const fourOfFive = assertProductFirstPerson({
      short_description: desc,
      test_period: 'six weeks', test_method: 'daily commute use', reviewer_name: 'Editorial', reviewer_date: '2026-09-26',
      verdict: '',
    });
    expect(fourOfFive.ok).toBe(true);
    // Clean strings never trip the first-person gate:
    expect(assertProductFirstPerson({ short_description: 'A simple tumbler.', verdict: '' }).ok).toBe(true);
    // First-person claims found in OTHER checked fields are gated the same way:
    expect(
      assertProductFirstPerson({ short_description: 'Fine.', why_we_recommend: 'We have used this pot for years.' }).ok,
    ).toBe(false);
  });

  it('PUBLISH GATE: validateProductClaims refuses a claim-bearing description with an empty basis, naming the missing fields (mirror of the article gate)', async () => {
    const { validateProductClaims } = await import('@/lib/seo');
    const row = {
      name: 'Muji Aroma Diffuser',
      short_description: 'A beautifully minimal ultrasonic aroma diffuser. See our honest recommendation and where to buy.',
      test_period: '', test_method: '', reviewer_name: '', reviewer_date: '', verdict: '',
    };
    const check = validateProductClaims(row);
    expect(check.ok).toBe(false);
    if (!check.ok) {
      expect(check.error).toMatch(/short_description/);
      expect(check.error).toMatch(/test_period/);
    }
    // WITH the basis filled, the same strings pass:
    expect(validateProductClaims({
      ...row,
      test_period: 'three months', test_method: 'daily use', reviewer_name: 'Editorial',
      reviewer_date: '2026-09-26', verdict: 'performed well',
    }).ok).toBe(true);
    // A clean description needs no basis:
    expect(validateProductClaims({ name: 'X', short_description: 'A simple tumbler.' }).ok).toBe(true);
  });

  it('PUBLISH GATE (route-level): POST /api/admin/products refuses publish; PUT /api/admin/products/[id] refuses the transition', async () => {
    const { POST } = await import('@/app/api/admin/products/route');
    const { PUT } = await import('@/app/api/admin/products/[id]/route');
    const { getDb } = await import('@/lib/db');
    const db = getDb(); // module singleton — NEVER closed in tests
    const roles = db.prepare('SELECT id FROM roles LIMIT 1').get() as any;
    db.prepare("INSERT INTO users (id, email, username, password_hash, first_name, last_name, role_id) VALUES ('u-r','r@t','r','$2a$10$abcdefghijklmnopqrstuv', 'R', 'U', ?)").run(roles.id);
    const authMod = await import('@/lib/auth');
    const jwt = require('jsonwebtoken');
    const token = jwt.sign({ id: 'u-r' }, process.env.AUTH_SECRET!, { expiresIn: '1h' });
    const original = authMod.getAuthUser;
    // @ts-expect-error test hook
    authMod.getAuthUser = async () => ({ id: 'u-r', role_id: roles.id, permissions: { all: true, products: true } });
    try {
      const { NextRequest } = require('next/server');
      const claimDesc = 'A beautifully minimal diffuser. See our honest recommendation and where to buy.';
      const base = {
        name: 'Gate Probe Product',
        brand_id: 'b-r',
        category_id: 'c-r',
        primary_image: '/uploads/gate.jpg',
        short_description: claimDesc,
        why_we_recommend: 'Sturdy build and honest pricing.', // opinion basis present
        seo_title: 'Gate Probe Product',
        seo_description: claimDesc,
        global_affiliate_url: 'https://example.com/x',
        global_active: true,
      };
      // POST create-as-published without basis → 422 naming the fields:
      const res = await POST(new NextRequest('http://localhost/api/admin/products', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...base, slug: 'gate-probe-r', status: 'published' }),
      }));
      expect(res.status).toBe(422);
      const body = await res.json();
      expect(body.error).toMatch(/Cannot publish/);
      expect(JSON.stringify(body.blockers)).toMatch(/test_period/);

      // PUT transition draft→published without basis → 422:
      db.prepare(`INSERT INTO products (id, name, slug, brand_id, category_id, status, primary_image, short_description, created_at)
        VALUES ('p-r-draft','Gate Probe Draft','gate-probe-draft','b-r','c-r','draft','/uploads/d.jpg','d', datetime('now'))`).run();
      const resPut = await PUT(new NextRequest('http://localhost/api/admin/products/p-r-draft', {
        method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status: 'published',
          short_description: claimDesc,
          seo_description: claimDesc,
          why_we_recommend: 'Sturdy build and honest pricing.',
          primary_image: '/uploads/gate.jpg',
        }),
      }), { params: Promise.resolve({ id: 'p-r-draft' }) } as any);
      expect(resPut.status).toBe(422);
      const bodyPut = await resPut.json();
      expect(JSON.stringify(bodyPut.blockers)).toMatch(/test_period/);

      // WITH the basis filled, the same PUT passes the claim gate (201/200 path):
      const resOk = await PUT(new NextRequest('http://localhost/api/admin/products/p-r-draft', {
        method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({
          status: 'published',
          short_description: claimDesc,
          seo_title: 'Gate Probe Draft',
          seo_description: claimDesc,
          why_we_recommend: 'Sturdy build and honest pricing.',
          primary_image: '/uploads/gate.jpg',
          global_affiliate_url: 'https://example.com/x',
          global_active: true,
          test_period: 'three months', test_method: 'daily use', reviewer_name: 'Editorial',
          reviewer_date: '2026-09-26', verdict: 'performed well',
        }),
      }), { params: Promise.resolve({ id: 'p-r-draft' }) } as any);
      expect(resOk.status).toBe(200);
    } finally {
      // @ts-expect-error restore
      authMod.getAuthUser = original;
    }
  });

  it('EMISSION (meta): generateMetadata drops the claim sentence from description AND og:description when the row has no basis', async () => {
    seedProduct({
      id: 'p-r-meta', name: 'Muji Aroma Diffuser', slug: 'muji-aroma-diffuser-r',
      short_description: 'A beautifully minimal ultrasonic aroma diffuser that doubles as ambient lighting. See our honest recommendation and where to buy.',
    });
    const mod = await import('@/app/(public)/product/[slug]/page');
    const m = await mod.generateMetadata({ params: Promise.resolve({ slug: 'muji-aroma-diffuser-r' }) } as any);
    const og = (m as any).openGraph || {};
    const fails: string[] = [];
    if (CLAIM_RE.test(String(m.description || ''))) fails.push(`description still claims: "${m.description}"`);
    if (CLAIM_RE.test(String(og.description || ''))) fails.push(`og.description still claims: "${og.description}"`);
    expect(
      fails.length === 0 ? '' :
      `PRODUCT META EMISSION GAPS (UNIT R): ${fails.join('; ')} — meta description and og:description route through the shared gate.`,
    ).toBe('');
  });

  it('EMISSION (visible): the page renders the gated short_description, why_we_recommend and JSON-LD — claims removed, empty renders nothing', async () => {
    seedProduct({
      id: 'p-r-vis', name: 'Gate Visible Product', slug: 'gate-visible-r',
      short_description: 'Premium wireless earbuds with adaptive noise cancellation. The best-sounding true wireless earbuds we have tested.',
      why_we_recommend: 'We recommend this lamp after years of use.',
    });
    const mod = await import('@/app/(public)/product/[slug]/page');
    const Page = mod.default;
    const html = renderToStaticMarkup(await (Page as any)({ params: Promise.resolve({ slug: 'gate-visible-r' }) } as any));
    const fails: string[] = [];
    if (CLAIM_RE.test(html)) fails.push('rendered HTML still carries a claim');
    if (!html.includes('Premium wireless earbuds with adaptive noise cancellation.')) fails.push('clean sentence was lost (strip must be removal-only, never deletion of the row)');
    if (html.includes('We recommend this lamp')) fails.push('why_we_recommend first-person claim not gated');
    if (html.includes('Why We Recommend It') ) fails.push('why_we_recommend block should not render when its text strips to empty');
    expect(fails.length === 0 ? '' : `PRODUCT PAGE EMISSION GAPS (UNIT R): ${fails.join('; ')}`).toBe('');
  });

  it('EMISSION (JSON-LD): buildProductSchema emits the gated description — or none when the gate empties it', async () => {
    seedProduct({
      id: 'p-r-ld', name: 'Gate LD Product', slug: 'gate-ld-r',
      short_description: 'A beautifully minimal ultrasonic aroma diffuser. See our honest recommendation and where to buy.',
    });
    const page = await import('@/app/(public)/product/[slug]/page');
    const Page = page.default;
    const html = renderToStaticMarkup(await (Page as any)({ params: Promise.resolve({ slug: 'gate-ld-r' }) } as any));
    const match = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
    expect(match).not.toBeNull();
    const schema = JSON.parse(match![1]);
    if (CLAIM_RE.test(String(schema.description || ''))) {
      throw new Error(`JSON-LD description still claims: "${schema.description}"`);
    }
    // The claim sentence is gone; the clean remainder (or absence) is what emits.
    expect(schema.description === undefined || schema.description === 'A beautifully minimal ultrasonic aroma diffuser.').toBe(true);
  });

  it('STRUCTURAL: all four emission points route through the shared gate (not bypassable)', async () => {
    const { readFileSync } = require('fs');
    const { join } = require('path');
    const pageSrc = readFileSync(join(process.cwd(), 'src', 'app', '(public)', 'product', '[slug]', 'page.tsx'), 'utf8');
    const schemaSrc = readFileSync(join(process.cwd(), 'src', 'lib', 'product-schema.ts'), 'utf8');
    const fails: string[] = [];
    if (!/safeProductDescription/.test(pageSrc)) fails.push('product page: generateMetadata/og no longer route descriptions through safeProductDescription');
    if (!/safeProductDescription/.test(pageSrc)) fails.push('product page: visible short_description/why_we_recommend no longer gated');
    if (!/safeProductDescription|stripProductDescriptionClaims/.test(schemaSrc)) fails.push('product-schema: JSON-LD description no longer gated');
    if (!/validateProductClaims/.test(readFileSync(join(process.cwd(), 'src', 'lib', 'product-write-validation.ts'), 'utf8'))) {
      fails.push('product-write-validation: publish blockers no longer call validateProductClaims');
    }
    expect(fails.length === 0 ? '' : `UNIT R BYPASS: ${fails.join('; ')}`).toBe('');
  });

  it('R4 REPORT: the 20 live prod descriptions through the gate with an EMPTY basis — before/after printed for owner approval', async () => {
    const { stripProductDescriptionClaims } = await import('@/lib/seo');
    // Fresh prod rows (public API read, 2026-09-26). seo_description is the
    // meta/og/JSON-LD source (p.seo_description || p.short_description);
    // short_description is the visible <p> and the JSON-LD fallback.
    const live: [string, string][] = [
      ['muji-aroma-diffuser', 'A beautifully minimal ultrasonic aroma diffuser that doubles as ambient lighting. See our honest recommendation and where to buy.'],
      ['aesop-resurrection-hand-wash', 'Gentle hand wash with orange, rosemary, and lavender. Our honest take on whether this luxury essential is worth the price.'],
      ['le-creuset-dutch-oven', 'The iconic enameled cast iron Dutch oven. A kitchen investment that genuinely lasts a lifetime. Our full recommendation.'],
      ['bang-olufsen-beoplay-h95', 'Premium wireless headphones with adaptive ANC. For those who want the absolute best in wireless audio.'],
      ['away-carry-on', 'Durable polycarbonate carry-on with interior compression. A practical, well-designed carry-on for frequent travelers.'],
      ['muji-cotton-bed-sheets', 'Organic cotton bed sheets with a soft, washed texture. Simple, well-made sheets at a fair price.'],
      ['aesop-parsley-seed-cleanser', 'Gentle gel cleanser with parsley seed, grape seed, and green tea. Leaves skin clean without stripping.'],
      ['le-creuset-stoneware-mug', 'Dense stoneware mug that keeps drinks hotter for longer. A small daily luxury that elevates your morning routine.'],
      ['bang-olufsen-beosound-a1', 'Portable Bluetooth speaker with true360 omnidirectional sound. One of the best-sounding portable speakers at any price.'],
      ['muji-travel-organizer-set', 'Set of mesh and nylon organizer pouches for packing. Simple, functional, and well-priced travel essentials.'],
      ['aesop-reverence-hand-balm', 'Rich, nourishing hand balm with vetiver root and petitgrain. Genuinely effective with a grounding, earthy scent.'],
      ['le-creuset-skillet', 'Cast iron skillet with enamel interior. A versatile pan that handles everything from searing to baking.'],
      ['away-everywhere-bag', 'Versatile travel bag that works as a personal item or weekender. Smart organization and sturdy construction.'],
      ['muji-led-desk-lamp', 'Minimalist LED desk lamp with adjustable brightness. Clean design that disappears into any workspace.'],
      ['bang-olufsen-beoplay-ex', 'Premium wireless earbuds with adaptive noise cancellation. The best-sounding true wireless earbuds we have tested.'],
      ['aesop-geranium-body-cleanser', 'Low-foam gel body cleanser with geranium leaf and bergamot. Transforms a daily shower into something genuinely pleasant.'],
      ['muji-stainless-steel-tumbler', 'Slim, double-walled stainless steel tumbler that keeps drinks at temperature for hours. Clean, reliable, affordable.'],
      ['le-creuset-salt-pepper-mills', 'Stoneware salt and pepper mills with carbon steel mechanism. Good-looking mills with reliable grind mechanisms.'],
      ['away-toiletry-bag', 'Water-resistant toiletry bag with smart compartments and a useful hanging hook. Well-organized travel essential.'],
      ['muji-ultrasonic-humidifier', 'Quiet ultrasonic humidifier in signature minimal white. Reliable, quiet, and visually unobtrusive home essential.'],
    ];
    console.log('UNIT R4 REPORT — meta/og/JSON-LD description through the shared gate, EMPTY basis (owner approves the visible result):');
    for (const [slug, desc] of live) {
      const g = stripProductDescriptionClaims(desc);
      console.log(`  ${slug}\n    before: ${JSON.stringify(desc)}\n    after:  ${JSON.stringify(g.description)}${g.stripped.length ? ' (stripped: ' + JSON.stringify(g.stripped) + ')' : ' (unchanged)'}`);
    }
    console.log('  NOTE: an emptied description means the page emits NO meta description — Google then writes the snippet from page content instead.');
    expect(live.length).toBe(20);
  });
});
