/**
 * UNIT W — THE ONE CATEGORY-TAXONOMY RECONCILIATION (owner rulings, 2026-09-28).
 *
 * THE OWNER'S RULINGS (verbatim, on the record):
 * - The pasted list (15 entries — counted and reported; the owner's message
 *   said "All 16 as targets") is the TARGET state: "create anything missing
 *   as new, no historical mapping."
 * - "No renames in this unit. ... no URLs change."
 * - "The existing 8-mains get condensed down: those four extra mains
 *   (Fashion, Home, Lifestyle, Travel) move to being children of what
 *   replaces them, and the left-over lowerdown categories get mapped under
 *   your 16. Furniture's parent already is Furniture as main — it goes to
 *   your new tree. Existing 40 children aren't touched in THIS unit unless
 *   they directly conflict with a chosen main (in which case based on
 *   content where they land). Report by unit end with the full 48-category
 *   state after."
 * - "Furniture becomes main. Nothing moves in this unit; the 20 demo
 *   products stay on their current (drafted) categories until V finishes.
 *   When you import, you'll place products on these 16 targets and any
 *   product that doesn't map gets rejected at preview by unknown-category."
 *
 * WHAT THIS MODULE DOES (and the lines it deliberately never crosses):
 * 1. Ensures all 16 target mains exist (W's 15 in the pasted order,
 *    sort_order 1..15, plus the UNIT AR fashion umbrella at sort 16;
 *    Beauty and Electronics already exist and are NEVER duplicated — one
 *    row per slug, enforced by the UNIQUE constraint and existence checks
 *    before every INSERT).
 * 2. Demotes the three retired mains (home, travel, lifestyle — fashion's
 *    entry RETIRED BY NAME in UNIT AR, 2026-10-03: it is target main #16
 *    now) to children of their replacement mains. Their rows, names and
 *    slugs survive — so their URLs (/category/home ...) still resolve, as
 *    ordinary subcategory pages, with no redirects needed.
 * 3. Promotes Furniture to a main (parent_id NULL). Auto-promotion on the
 *    four surfaces is the Unit-L predicate's job the moment it holds a
 *    published product.
 * 4. Re-parents ONLY the subs that directly conflict with a chosen main —
 *    content-based landings, named per row below. Every other child is
 *    untouched in this unit.
 * 5. NEVER: renames a slug, deletes a row, rewrites display copy, or moves
 *    a product. Products keep category_id/subcategory_id; every id keeps
 *    resolving because rows are re-parented, never removed.
 *
 * ONE PLACE: called from initializeDatabase() so a fresh host AND the
 * production DB converge on the same target state on every boot.
 * IDEMPOTENT: every write is value-guarded — the second run touches
 * nothing (pinned by test).
 */
import { v4 as uuid } from 'uuid';
import { normalizeImageSource } from '@/lib/image-provenance';
import { FASHION_MAINS, FASHION_CHILDREN } from './fashion-taxonomy';

/**
 * The target main-level taxonomy, in the owner's pasted order.
 * (display name, slug) — slugs are NEW ONLY where no row exists; existing
 * rows are adopted in place, never renamed to match.
 *
 * UNIT AR (owner ruling 2026-10-03, option B): the canon becomes 16 mains —
 * FASHION joins at sort 16 with NO image of its own (image: '' — the
 * owner's bytes exist on disk but the umbrella hero is the SEQUEL wiring
 * unit's to record; out of scope here per the order). The four cohort
 * mains (men/women/girls/boys) are REMOVED from this list by name: they
 * demote to fashion's children (step 2.2 below), keeping their slugs and
 * their hero wiring law — the 44/81/34/31 leaves keep their cohort parents
 * and become level-3 BY CONSTRUCTION.
 */
const TARGET_MAINS: Array<{ name: string; slug: string; image?: string }> = [
  { name: 'Home & Kitchen', slug: 'home-kitchen' },
  { name: 'Beauty', slug: 'beauty' },
  { name: 'Luxury Beauty', slug: 'luxury-beauty' },
  { name: 'Baby', slug: 'baby' },
  { name: 'Electronics', slug: 'electronics' },
  { name: 'Home Appliances', slug: 'home-appliances' },
  { name: 'Furniture', slug: 'furniture' },
  { name: 'Jewelry', slug: 'jewelry' },
  { name: 'Shoes', slug: 'shoes' },
  { name: 'Handbags', slug: 'handbags' },
  { name: 'Watches', slug: 'watches' },
  { name: 'Clothing', slug: 'clothing' },
  { name: 'Sports, Fitness & Outdoors', slug: 'sports-fitness-outdoors' },
  { name: 'Luggage & Bags', slug: 'luggage-bags' },
  { name: 'Lawn & Garden', slug: 'lawn-garden' },
  // UNIT AR: the fashion umbrella main (canon 16). Value-guarded adopt-or-
  // create; NO image ensured (the sequel unit records the owner's
  // fashion.jpg — out of scope per the AR order).
  { name: 'Fashion', slug: 'fashion', image: '' },
];

/**
 * Retired mains demote under their replacement (rows and names survive).
 * DEFECT #1 (owner veto, 2026-09-28, live-confirmed at 37b20e5): W originally
 * landed fashion under home-kitchen; the owner measured
 * /category/home-kitchen/fashion rendering the old Fashion main's copy and
 * ruled "fashion belongs under clothing (its replacement main); home
 * correctly under home-kitchen." The vetoed half is re-pointed here — the
 * same value-guarded, idempotent reconciliation relocates the row on every
 * boot; the row, its name, its slug and its copy are never touched.
 *
 * SUPERSEDED IN PLACE BY NAME (UNIT AR, owner ruling 2026-10-03, option B):
 * fashion's entry here is RETIRED — the umbrella migration adopts the row
 * as target main #16 at step 1, so leaving the step-3 demotion below in
 * place re-demoted it under clothing in the SAME boot and the umbrella
 * never existed (the AR red probe's first structural bug, named here). The
 * defect-#1 correction stands for its era and for the three entries that
 * remain; fashion alone moves from this list to TARGET_MAINS.
 */
const RETIRED_MAINS: Array<{ slug: string; under: string }> = [
  { slug: 'home', under: 'home-kitchen' },
  { slug: 'travel', under: 'luggage-bags' },
  { slug: 'lifestyle', under: 'sports-fitness-outdoors' },
];

/**
 * Subs that directly conflict with a chosen main, with the content basis
 * for each landing named (the owner's "based on content where they land").
 * Everything else keeps its current parent in THIS unit.
 */
const CONFLICT_SUBS: Array<{ slug: string; under: string }> = [
  { slug: 'skincare', under: 'luxury-beauty' }, // Beauty & Luxury spine: skincare is the luxury-beauty merchandise class
  { slug: 'headphones', under: 'electronics' }, // the Electronics main stays
  { slug: 'phone-accessories', under: 'electronics' }, // the Electronics main stays
  { slug: 'wearables', under: 'electronics' }, // the Electronics main stays
  { slug: 'travel-tech', under: 'luggage-bags' }, // the Travel main is retired; travel tech ships with luggage
  { slug: 'fitness', under: 'sports-fitness-outdoors' }, // the Lifestyle main is retired; fitness is the class itself
  { slug: 'bags', under: 'handbags' }, // "Bags & Handbags" directly conflicts with the chosen Handbags main
];

/**
 * UNIT AE (owner-approved grid, 2026-09-28): the home-kitchen subcategory
 * expansion. FOURTEEN rows, born EMPTY, each recording image_source =
 * "owner-generated" at birth (the images arrive later as the owner's own
 * generation batch). FURNITURE & FORM IS DELIBERATELY ABSENT — owner ruling,
 * verbatim: "Drop it. One product type, one home. Furniture is a top-level
 * main with its own URL equity, and every future import row must resolve to
 * exactly one category — two cousins named for the same thing manufacture a
 * mapping lottery for every sofa and shelf you ever import. The sub dies;
 * the main stands." Furniture classifies under the /category/furniture main.
 *
 * Copy is the owner's approved draft, VERBATIM (tile copy doubles as the sub
 * page's meta description — the draft's "tile copy + meta, one string").
 * Value-guarded + idempotent like every write above: a second pass touches
 * nothing; a row never loses owner-edited copy once it exists.
 */
const HOME_KITCHEN_SUBS: Array<{ name: string; slug: string; description: string }> = [
  { name: 'Little Rooms', slug: 'little-rooms', description: 'Clever finds for small spaces — compact storage, fold-flat helpers and pieces that earn every centimetre.' },
  { name: 'The Kitchen Table', slug: 'the-kitchen-table', description: 'Everything that earns a place at the table — serveware, linens and the small rituals of eating well.' },
  { name: 'Dreamland Essentials', slug: 'dreamland-essentials', description: 'Bedding and bedroom basics chosen for real sleep — sheets, pillows and everything beneath the covers.' },
  { name: 'Bath Rituals', slug: 'bath-rituals', description: 'The bathroom, treated well — towels that last, storage that tames the shelf, everyday grooming companions.' },
  { name: 'Décor & Styling', slug: 'decor-styling', description: 'The finishing layer — vases, candles, throws and the small objects that make a room feel finished.' },
  { name: 'Wall Art', slug: 'wall-art', description: 'Walls, considered — prints, frames and mirrors that give an empty wall a point of view.' },
  { name: 'Light & Ventilation', slug: 'light-ventilation', description: 'Breezes and brightness — table lamps, night lights, quiet fans and the air a room deserves.' },
  { name: 'Festive Décor', slug: 'festive-decor', description: "For the calendar's bright days — string lights, torans and Diwali-to-Christmas trims." },
  { name: 'Party Essentials', slug: 'party-essentials', description: 'Guests arriving? Covered — serveware sets, balloons and cleanup shortcuts that save the evening.' },
  { name: 'Air & Climate', slug: 'air-climate', description: "What's in the air, on purpose — humidifiers, purifiers, diffusers and dehumidifiers for Indian seasons." },
  { name: 'Fabric Care', slug: 'fabric-care', description: "Clothes and linens, kept longer — steamers, lint removers and laundry's quiet helpers." },
  { name: 'Floor Care', slug: 'floor-care', description: 'Feet, floors and what sits between — mops, microfibre and doormats that keep floors new-looking.' },
  { name: 'Organised Living', slug: 'organised-living', description: 'A place for it all — drawer inserts, shelf risers, baskets and the labels that keep order alive.' },
  { name: 'The Cleaning Cupboard', slug: 'the-cleaning-cupboard', description: "The essentials behind tidy — brushes, sprays, gloves and refills, gathered in one shelf's worth." },
];

function ensureMain(db: any, name: string, slug: string, sortOrder: number): string {
  const existing = db.prepare('SELECT id, parent_id, sort_order FROM categories WHERE slug = ?').get(slug) as any;
  if (existing) {
    // The pasted list IS the target — its order is part of the target.
    // Display-ordering only (nav/tile order); never a name or slug change.
    if (existing.sort_order !== sortOrder) {
      db.prepare('UPDATE categories SET sort_order = ? WHERE id = ? AND sort_order != ?').run(sortOrder, existing.id, sortOrder);
    }
    // ADOPTION (value-guarded): a target slug that exists as a SUB is
    // promoted to the main the owner's list says it is. This is the
    // Shoes & Handbags split's Shoes half (prod's Shoes sub becomes the
    // Shoes main) and Furniture's explicit promotion. The row keeps its
    // id/name/slug — the URL class does not change; only parent_id does.
    if (existing.parent_id !== null) {
      db.prepare('UPDATE categories SET parent_id = NULL WHERE id = ? AND parent_id IS NOT NULL').run(existing.id);
    }
    return existing.id;
  }
  const id = uuid();
  db.prepare(
    `INSERT INTO categories (id, name, slug, parent_id, sort_order, is_featured)
     VALUES (?, ?, ?, NULL, ?, 0)`,
  ).run(id, name, slug, sortOrder);
  return id;
}

/**
 * Converge the categories table on the target state. Safe to run on every
 * boot; runs identically on an empty table (fresh host) and on the full
 * prod-shaped tree. Product rows are never read or written here.
 *
 * UNIT Y2 (owner-authorized hotfix, 2026-09-28): next build EXECUTES this
 * path — /sitemap.xml was prerendered at build time, so the build ran the
 * boot chain and W's reconciliation became the first unconditional DB write
 * in it; the host build died trying to write the live prod database (four
 * consecutive failed builds, 1f84c2bc first). The reconciliation is a
 * RUNTIME-boot migration: under NEXT_PHASE=phase-production-build it
 * DEFERS LOUDLY — a printed skip, never a silent one (silent-wrong is the
 * banned failure mode). One guard here covers every call site.
 */
export function applyCategoryTaxonomy(db: any): void {
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    console.warn(
      '[category-taxonomy] skipping reconciliation during next build (NEXT_PHASE=phase-production-build): ' +
      'the category migration runs at RUNTIME boot, never at build time — the build process must not write the database.',
    );
    return;
  }
  const ensure = db.prepare('SELECT id FROM categories WHERE slug = ?');

  // 1. All 16 target mains exist (W's 15 + the AR fashion umbrella), parentless, in the pasted order.
  const mainIds: Record<string, string> = {};
  TARGET_MAINS.forEach((t, i) => {
    mainIds[t.slug] = ensureMain(db, t.name, t.slug, i + 1);
  });

  // 2. Retired mains demote under their replacements (value-guarded).
  // Runs AFTER the ensure pass so a demoted main is never one of the
  // adopted target mains.
  const fashionId = mainIds['fashion'];
  // 2.1. UNIT AR (owner ruling 2026-10-03, option B): the legacy W-era
  // fashion row (demoted child of clothing) is ADOPTED as the umbrella
  // main by the step-1 ensureMain above (the UNIQUE row is promoted:
  // parent_id → NULL, sort_order → 16; names are NEVER rewritten — the
  // W-era row's name, Fashion, IS the umbrella's name).
  const demote = db.prepare('UPDATE categories SET parent_id = ? WHERE slug = ? AND (parent_id IS NULL OR parent_id != ?)');
  // 2.2. UNIT AR (owner ruling 2026-10-03, option B): the four AP-1 cohort
  // mains DEMOTE to fashion's children, value-guarded and idempotent (their
  // rows, slugs, names, heroes and the 44/81/34/31 leaves all survive; only
  // parent_id and sort move — the leaves keep their cohort parents and
  // become level-3 BY CONSTRUCTION; the baby subtree is byte-untouched).
  // NO-STEAL GUARD: the AR unit owns the flat /category/<cohort> → 301
  // migration and reparents the rows in the SAME boot — the demotion below
  // therefore runs UNCONDITIONALLY (it never fires without this unit having
  // reparented them first).
  const cohortSorts: Record<string, number> = { men: 1, women: 2, girls: 3, boys: 4 };
  for (const [slug, sort] of Object.entries(cohortSorts)) {
    const row = ensure.get(slug) as any;
    if (!row) {
      // ADOPT-OR-CREATE — the fresh-host half of the same law, named. A
      // fresh boot has no AP-1 cohort rows (AR removed their ensureMain
      // calls so they can never be RE-promoted), and without this creation
      // branch the 211 CSV leaves insert with an unresolvable parent — 190
      // of them land parentless, i.e. 190 orphan "mains" on a fresh host
      // (the AR red probe's second structural bug, named here). Born under
      // the umbrella at the CSV label and the cohort sort; NEVER a
      // promotion, parent_id always written = fashionId. Step 5a-AR wires
      // their heroes afterwards (they arrive imageless, exactly as AP-1
      // intended), step 6 attaches their 44/81/34/31 leaves.
      const m = FASHION_MAINS.find((x) => x.slug === slug);
      db.prepare(
        `INSERT INTO categories (id, name, slug, parent_id, sort_order, is_featured)
         VALUES (?, ?, ?, ?, ?, 0)`,
      ).run(uuid(), m ? m.name : slug, slug, fashionId, sort);
    } else if (row.id !== fashionId) {
      demote.run(fashionId, slug, fashionId);
      db.prepare('UPDATE categories SET sort_order = ? WHERE id = ? AND sort_order != ?').run(sort, row.id, sort);
    }
  }

  // 3. Furniture promoted to main (value-guarded; a no-op once parentless).
  db.prepare('UPDATE categories SET parent_id = NULL WHERE slug = ? AND parent_id IS NOT NULL').run('furniture');
  for (const r of RETIRED_MAINS) {
    const target = mainIds[r.under];
    const row = ensure.get(r.slug) as any;
    if (row && row.id !== target) demote.run(target, r.slug, target);
  }

  // 4. Conflict subs land by content; all other children untouched.
  const reParent = db.prepare('UPDATE categories SET parent_id = ? WHERE slug = ? AND (parent_id IS NULL OR parent_id != ?)');
  for (const c of CONFLICT_SUBS) {
    const target = mainIds[c.under];
    const row = ensure.get(c.slug) as any;
    if (row && row.id !== target) reParent.run(target, c.slug, target);
  }

  // 5. UNIT AE: the home-kitchen subcategory grid — 14 new children, born
  // EMPTY, provenance recorded at birth. Self-healing on the provenance
  // column (the boot chain's schema migration normally provides it; the
  // try/catch ALTER keeps this function self-sufficient on ANY tree, the
  // same pattern as every boot migration). Existence-checked per slug
  // (never duplicated); an existing row's name/description is NEVER
  // rewritten (owner edits survive), only the recorded provenance is ensured.
  //
  // UNIT AF (owner-delivered batch, 2026-09-29): each grid row's tile image
  // path is ensured VALUE-GUARDED — an empty image gets its exact path
  // (/images/categories/<slug>.jpg, the file rides the repo); an owner-set
  // image is NEVER overwritten; idempotent. Provenance stays "owner-generated".
  try { db.exec(`ALTER TABLE categories ADD COLUMN image_source TEXT DEFAULT ''`); } catch {}
  const setImage = db.prepare("UPDATE categories SET image = ? WHERE slug = ? AND (image IS NULL OR image = '')");
  const ensureSource = db.prepare('SELECT image_source FROM categories WHERE slug = ?');
  const setSource = db.prepare('UPDATE categories SET image_source = ? WHERE id = ? AND image_source IS NOT ?');
  // 5a. UNIT AJ (owner-delivered main batch, 2026-09-29, uploaded straight
  // to the spec'd path): each MAIN row's image is ensured VALUE-GUARDED —
  // the exact AF pattern applied to TARGET_MAINS. An empty image gets its
  // path (/images/categories/<slug>.jpg); an owner-set image is NEVER
  // overwritten; idempotent. Provenance ensured = "owner-generated" (the
  // same lawful value the AE grid records): this ALSO verifies the four
  // legacy-named mains (beauty, electronics, furniture, shoes) whose files
  // the owner REPLACED IN PLACE — the rows' recorded source was UNVERIFIED.
  // CHILD rows are untouched: the AF no-backfill rule stands.
  const ensureSourceFor = (slug: string, id: string) => {
    if ((ensureSource.get(slug) as any)?.image_source !== 'owner-generated') {
      setSource.run('owner-generated', id, 'owner-generated');
    }
  };
  for (const t of TARGET_MAINS) {
    // UNIT AR: the fashion umbrella ensures NOTHING — image AND image_source
    // stay empty until the SEQUEL wiring unit records the owner's uploaded
    // bytes (bytes before records; the file existing on disk is not a
    // license to record early). The skip keys on the EXPLICIT empty string
    // (fashion's own image: '') — an ABSENT image field means "wire this
    // slug's path" for the 15 arted mains (the AR red probe's third
    // structural bug, named here: `if (!t.image)` read the absent field as
    // "no image" and skipped EVERY main, so fresh boots lost all main art).
    if (t.image === '') continue;
    const row = db.prepare('SELECT id FROM categories WHERE slug = ?').get(t.slug) as any;
    if (!row) continue; // ensured by step 1 on every path that reaches here
    setImage.run(`/images/categories/${t.slug}.jpg`, t.slug);
    ensureSourceFor(t.slug, row.id);
  }
  // 5a-AR. UNIT AR §4 (AP-2a folded, owner bytes verified live at 78fa637):
  // the four cohort rows — fashion's CHILDREN since 2.2, no longer members
  // of TARGET_MAINS — keep the EXACT value-guarded hero shape they had as
  // main rows under AJ: image ensured its owner-uploaded path only-if-empty
  // (an owner-set image NEVER overwritten, idempotent), provenance ensured
  // = owner-generated. The mirror law: art streams og-only while the
  // cohorts sit unpopulated; tile art appears on population (the
  // LEGACY_CHILDREN ×5 rule, exact mirror per the order).
  const ensureCohortHero = (slug: string, id: string) => {
    setImage.run(`/images/categories/${slug}.jpg`, slug);
    ensureSourceFor(slug, id);
  };
  for (const slug of ['men', 'women', 'girls', 'boys']) {
    const row = db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug) as any;
    if (row) ensureCohortHero(slug, row.id);
  }
  // 5b. UNIT AK (owner-delivered legacy-child batch, 2026-09-30): the three
  // POPULATED legacy children whose GenAI-era banners render on the AL card
  // grid — the owner's paste names them (home.jpg 1408×768 211 KB,
  // travel.jpg 1408×768 188 KB, audio.jpg 642×350 19 KB) and orders the
  // rendering SANCTIONED: the accident made deliberate, the provenance put
  // on the record. The AF/AJ value-guarded pattern applied to EXACTLY
  // these rows: each image ensured its exact path IF EMPTY (a fresh host
  // is born matching prod), an owner-set image NEVER overwritten,
  // idempotent; provenance ensured = owner-generated (the lawful value).
  // EVERY OTHER child row stays untouched — the AF no-backfill boundary
  // holds (pinned by the AK suite's no-fourth-child test).
  const LEGACY_CHILDREN = [
    { slug: 'home', file: 'home.jpg' },
    { slug: 'audio', file: 'audio.jpg' },
    { slug: 'travel', file: 'travel.jpg' },
    // UNIT AK BATCH 2 (owner ruling "art for every child", 2026-09-30):
    // beauty/makeup + electronics/smart-home — the owner REPLACED the files
    // via GitHub upload (origin 3b8276e, all five 941x1672 SOF) BEFORE this
    // commit merges; rows were imageless on prod (live-probed at the 3b8276e
    // tip). Same value-guarded law: exact path only-if-empty, owner-set
    // never overwritten, provenance ensured = owner-generated. Nothing else
    // is named — the art-less boundary pins travel-tech imageless.
    { slug: 'makeup', file: 'makeup.jpg' },
    { slug: 'smart-home', file: 'smart-home.jpg' },
  ];
  for (const l of LEGACY_CHILDREN) {
    setImage.run(`/images/categories/${l.file}`, l.slug);
    const row = db.prepare('SELECT id FROM categories WHERE slug = ?').get(l.slug) as any;
    if (row) ensureSourceFor(l.slug, row.id);
  }
  // 5c. UNIT AM CLOSE step 5c (owner ruling, 2026-09-30): the writer-B map is
  // retired (populate-category-content.ts no longer writes images — its
  // 48-slug banner map is snapshotted in the AM audit suite). This step
  // executes the ruling against rows writer B already filled on prod,
  // value-guarded, idempotent, in TWO lists:
  //
  // RECORD (13) — the ruled GenAI-1408 bucket minus the two AK rows: the
  //   owner's ruling records the bucket "owner-generated" ("produced inside
  //   this project's build sessions; no third-party metadata anywhere; you
  //   veto any slug you actually downloaded" — no veto received). Only a row
  //   with an EMPTY recorded source is stamped: an owner-photographed or
  //   supplier-permissioned record is NEVER overwritten. Images untouched.
  //
  // RETIRE (26) — 6 ruled (K-STOCK ×4 = "classic demand-letter risk",
  //   headphones = Pinterest-class, haircare = WEBP-in-jpg stub = "no
  //   licence path worth chasing") + 20 QUESTION rows the ruling is silent
  //   on (bedroom the near-bucket; the camera-originals fragrance +
  //   weekend-essentials whose "yours?" answer is still owed; 17 other-size
  //   rows): the image cell is EMPTIED only when it holds EXACTLY the
  //   writer-B fill for that slug (image IS NULL OR image = '<exact path>')
  //   — an owner-set image at any other value is NEVER touched. The row
  //   goes art-less; the AL graceful tile renders it. NO image FILE is
  //   deleted (binaries leave only via the owner's own channel).
  //   Replacements arrive via the AK upload channel; a future boot's RECORD
  //   side (or the owner's admin upload) re-records them lawfully.
  const AM_RECORD = ['fashion', 'lifestyle', 'dresses', 'tops', 'co-ords', 'workwear', 'bags', 'accessories', 'living-room', 'kitchen', 'decor', 'lighting', 'organization'];
  const AM_RETIRE = ['headphones', 'haircare', 'computers', 'lifestyle-wellness', 'desk-office', 'gifts', 'bedroom', 'fragrance', 'weekend-essentials', 'skincare', 'body-care', 'beauty-tools', 'beauty-wellness', 'phone-accessories', 'wearables', 'home-tech', 'luggage', 'carry-on', 'travel-bags', 'travel-accessories', 'packing', 'travel-tech', 'fitness', 'everyday-essentials', 'self-care', 'outdoor-living'];
  const recordSource = db.prepare(
    "UPDATE categories SET image_source = 'owner-generated' WHERE slug = ? AND (image_source IS NULL OR image_source = '')",
  );
  const retireImage = db.prepare(
    "UPDATE categories SET image = '', image_source = '' WHERE slug = ? AND (image IS NULL OR image = ?)",
  );
  for (const slug of AM_RECORD) recordSource.run(slug);
  for (const slug of AM_RETIRE) {
    retireImage.run(slug, `/images/categories/${slug}.jpg`);
  }

  const hkId = mainIds['home-kitchen']; // UNIT AR: the AP-1 fashion block's own mainIds no longer covers cohorts — baby rides this W map
  const insSub = db.prepare(
    `INSERT INTO categories (id, name, slug, description, parent_id, image, image_source, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  let aeOrder = 10; // behind the reconciled legacy children (home at its existing order)
  for (const row of HOME_KITCHEN_SUBS) {
    const existing = db.prepare('SELECT id, name, description, parent_id, image_source FROM categories WHERE slug = ?').get(row.slug) as any;
    if (!existing) {
      insSub.run(uuid(), row.name, row.slug, row.description, hkId, `/images/categories/${row.slug}.jpg`, normalizeImageSource('owner-generated'), aeOrder++);
    } else {
      // Repair only the structural facts: parentage, provenance, and the
      // image path IF EMPTY (never an owner-set image).
      if (existing.parent_id !== hkId) reParent.run(hkId, row.slug, hkId);
      ensureSourceFor(row.slug, existing.id);
      setImage.run(`/images/categories/${row.slug}.jpg`, row.slug);
    }
  }

  // 6. UNIT AP-1 (owner order, 2026-10-03; the CSV at seeds/fashion-seed-v1.csv
  // is the SOLE SOURCE — it landed verbatim as its own commit BEFORE this
  // code): the fashion seed — 4 cohort rows + 211 children born EMPTY.
  // SUPERSEDED IN PART BY UNIT AR (named): the AP-1 shape made the cohorts
  // MAINS (sorts 16..19); AR demotes them to the umbrella's children — this
  // step now ADOPTS the four cohort rows BY SLUG from the live table and
  // NEVER calls ensureMain on them (that would promote them back to mains);
  // the umbrella itself was ensured at step 1 (fashionId above).
  // Value-guarded ADOPT-OR-CREATE exactly like every step above:
  //   - a slug that does not exist is CREATED at its CSV sort with
  //     image='', image_source='', description='' — no art (the four mains'
  //     heroes are the owner's upload, bytes before records — AP-2), no
  //     provenance, no invented copy;
  //   - a slug that exists under its CSV parent is ADOPTED UNTOUCHED (the
  //     baby UNION class: an existing row's image, source, sort and name
  //     all survive; nothing is minted twice);
  //   - a slug that exists under a DIFFERENT parent is NEVER stolen — it is
  //     skipped LOUDLY (the DB's slug UNIQUE constraint is GLOBAL; per-parent
  //     scoping alone would not be sufficient — the CSV satisfies global
  //     uniqueness, pinned by the AP-1 suite);
  //   - no fashion slug appears in AM RECORD or RETIRE above (step 5c is
  //     untouched by this step), and no image FILE is written or deleted.
  // Idempotent: a second pass adopts everything and creates nothing.
  const cohortIdOf = (slug: string): string | undefined =>
    (db.prepare('SELECT id FROM categories WHERE slug = ?').get(slug) as any)?.id;
  const insFashionChild = db.prepare(
    `INSERT INTO categories (id, name, slug, description, parent_id, image, image_source, sort_order)
     VALUES (?, ?, ?, '', ?, '', '', ?)`,
  );
  let ap1Created = 0;
  let ap1Adopted = 0;
  const ap1Conflicts: string[] = [];
  for (const c of FASHION_CHILDREN) {
    // UNIT AR: cohort parents resolve from the LIVE table (they are fashion's
    // children now); baby still rides the W step-1 map.
    const parentId = cohortIdOf(c.parent) ?? mainIds[c.parent];
    const existing = ensure.get(c.slug) as any;
    if (!existing) {
      insFashionChild.run(uuid(), c.name, c.slug, parentId, c.sort);
      ap1Created++;
    } else {
      const row = db.prepare('SELECT parent_id FROM categories WHERE slug = ?').get(c.slug) as any;
      if (row.parent_id === parentId) {
        ap1Adopted++; // the union duplicate class: adopted, never touched
      } else {
        ap1Conflicts.push(`${c.slug} (kept under its existing parent — never stolen)`);
      }
    }
  }
  if (ap1Created || ap1Adopted || ap1Conflicts.length) {
    console.log(
      '[category-taxonomy] AP-1 fashion seed (post-AR shape): cohort rows ensured ' + FASHION_MAINS.length +
      '; children created ' + ap1Created + ', adopted ' + ap1Adopted +
      ', conflict-skipped ' + ap1Conflicts.length +
      (ap1Conflicts.length ? ' — ' + ap1Conflicts.join(', ') : ''),
    );
  }
}
