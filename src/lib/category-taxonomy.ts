/**
 * UNIT AS-1 — THE SITE-WIDE TAXONOMY ADOPTION (owner master plan, 2026-10-03).
 *
 * THE ORDER'S STRUCTURE LAW, EXECUTED HERE:
 * - seeds/alaya-taxonomy-v1.csv is the SOLE SOURCE (landed verbatim as its
 *   own commit BEFORE this code; the generated module src/lib/taxonomy-v1.ts
 *   is its boot-loadable form). This reconciliation adopts-or-creates ALL 451
 *   plan nodes value-guarded: parent, sort and LABEL from the CSV (labels are
 *   the one field the plan rewrites — AS-1's label law supersedes the W-era
 *   "no renames" clause BY NAME: the owner's master-plan labels win), and
 *   description filled only where empty (owner edits always survive).
 * - Every non-plan row parks under the `__parked-legacy__` anchor (owner
 *   ruling: level-0 storage, never routed, never rendered, excluded from
 *   nav/sitemap/tiles/badge math). A park is ONE parent-pointer edit on a
 *   subtree ROOT whose parent is a plan node or nothing; a non-plan row
 *   whose parent is also non-plan is never touched — chains stay intact,
 *   zero leaf re-parenting, fully reversible (211 AP-1 vibe rows PARK,
 *   nothing is ever deleted).
 * - The baby-fold: the existing21 baby children reparent 1:1 under the
 *   fashion L2 extension `baby-little-ones` ("Baby & Little Ones"), created
 *   ONLY when baby rows exist (a fresh host is born plan-only: 451 + anchor
 *   = 452 rows, pinned by the guard suite); the baby husk parks with the
 *   rest of the legacy rows.
 * - Drift rows are NEVER resurrected: luxury-beauty / luggage-bags / any
 *   pre-plan main that does not exist is simply not created (the prod
 *   incident class — an unconditional ensureMain resurrection — dies here);
 *   rows that DO exist on prod park like every other legacy row.
 * - Heroes: the file-backed pass wires exactly the on-disk plan heroes
 *   (fashion RELEASED by the owner's upload — the hold is lifted; bytes on
 *   disk wire themselves), the four cohort jpgs land on their CSV
 *   route-mapped nodes (Q2 ruling), baby.jpg lands on the extension node;
 *   depts whose files are not in the tree yet ship hero-less (they wire the
 *   instant their bytes land — AS-3's upload).
 * - Every write is value-guarded: the second run touches nothing (pinned).
 * - Fate tables print on every reconciliation that moves anything: adopt
 *   counts, park+301 pairs (the static table in src/lib/category-redirects.ts),
 *   the baby-fold, hero wiring, and the drift verification.
 *
 * ONE PLACE: called from initializeDatabase() and at the end of
 * seedDemoData()'s category block, so a fresh host AND the production DB
 * converge on the plan on every boot. NEVER touches a product row.
 *
 * SUPERSEDES BY NAME (this unit): the W/AR TARGET_MAINS + RETIRED_MAINS +
 * CONFLICT_SUBS machinery, the AE home-kitchen grid ensure (its 12 plan rows
 * live in the CSV now; wall-art / festive-decor are retired into
 * home-decor/wall-art-mirrors and party-seasonal-gifts/festive-seasonal-
 * decor — the legacy rows are never minted on a fresh host), and the AP-1
 * step-6 cohort/child creation (the 211 are legacy now: they park where
 * they exist and are never created anew).
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { v4 as uuid } from 'uuid';
import { FASHION_CHILDREN } from './fashion-taxonomy';
import { FASHION_REVIEW_ART } from './fashion-review-art';
import { ELECTRONICS_REVIEW_ART } from './electronics-review-art';
import { APPLIANCES_REVIEW_ART } from './appliances-review-art';
import { BEAUTY_REVIEW_ART } from './beauty-review-art';
import { HEALTH_REVIEW_ART } from './health-review-art';
import { HOME_REVIEW_ART } from './home-review-art';
import { TOYS_REVIEW_ART } from './toys-review-art';
import { SPORTS_REVIEW_ART } from './sports-review-art';
import { AUTOMOTIVE_REVIEW_ART } from './automotive-review-art';
import { COLLECTIBLES_REVIEW_ART } from './collectibles-review-art';
import { PARTY_REVIEW_ART } from './party-review-art';
import { LAWN_GARDEN_REVIEW_ART } from './lawn-garden-review-art';
import { TRAVEL_REVIEW_ART } from './travel-review-art';
import { ARTS_CRAFTS_SEWING_REVIEW_ART } from './arts-crafts-sewing-review-art';
import { TOOLS_HOME_IMPROVEMENT_INDUSTRIAL_REVIEW_ART } from './tools-home-improvement-industrial-review-art';
import { NODE_ART } from './category-image-manifest';
import { TAXONOMY_V1, PARKED_ANCHOR } from './taxonomy-v1';
import { lookupCategoryRedirect } from './category-redirects';

/** The fashion L2 extension node (baby-fold destination; NOT a CSV node). */
const BABY_EXTENSION = { slug: 'baby-little-ones', name: 'Baby & Little Ones' };

/** The four cohort jpgs → their CSV route-mapped nodes (owner Q2 ruling). */
const COHORT_HEROES: Array<[string, string]> = [
  ['men', 'men-s-wardrobe'],
  ['women', 'women-s-wardrobe'],
  ['girls', 'girls-clothing'],
  ['boys', 'boys-clothing'],
];

/**
 * UNIT AK (owner-delivered legacy-child banners, 2026-09-30): the populated
 * legacy rows whose GenAI-era banners render — value-guarded, exact path
 * only-if-empty, provenance ensured. travel/makeup double-cover with the
 * AS-1 file-backed pass (same exact paths); home/audio/smart-home are parked
 * legacy rows that keep their owner art (parked rows are never re-wired,
 * never re-sourced, never deleted).
 */
const LEGACY_CHILDREN = [
  { slug: 'home', file: 'home.jpg' },
  { slug: 'audio', file: 'audio.jpg' },
  { slug: 'travel', file: 'travel.jpg' },
  { slug: 'makeup', file: 'makeup.jpg' },
  { slug: 'smart-home', file: 'smart-home.jpg' },
];

/**
 * UNIT AM CLOSE step 5c (owner ruling, 2026-09-30) — RECORD / RETIRE lists
 * kept verbatim from the AM unit, with ONE AS-1 amendment BY NAME: RECORD
 * never stamps a PLAN node (plan nodes' provenance comes from the
 * file-backed pass — fashion included since the owner's release upload).
 */
const AM_RECORD = ['fashion', 'lifestyle', 'dresses', 'tops', 'co-ords', 'workwear', 'bags', 'accessories', 'living-room', 'kitchen', 'decor', 'lighting', 'organization'];
const AM_RETIRE = ['headphones', 'haircare', 'computers', 'lifestyle-wellness', 'desk-office', 'gifts', 'bedroom', 'fragrance', 'weekend-essentials', 'skincare', 'body-care', 'beauty-tools', 'beauty-wellness', 'phone-accessories', 'wearables', 'home-tech', 'luggage', 'carry-on', 'travel-bags', 'travel-accessories', 'packing', 'travel-tech', 'fitness', 'everyday-essentials', 'self-care', 'outdoor-living'];

export function applyCategoryTaxonomy(db: any): void {
  if (process.env.NEXT_PHASE === 'phase-production-build') {
    console.warn(
      '[category-taxonomy] skipping reconciliation during next build (NEXT_PHASE=phase-production-build): ' +
      'the category migration runs at RUNTIME boot, never at build time — the build process must not write the database.',
    );
    return;
  }
  // Self-sufficient provenance column (the boot chain's schema migration
  // normally provides it; same try/catch ALTER pattern as every boot migration).
  try { db.exec(`ALTER TABLE categories ADD COLUMN image_source TEXT DEFAULT ''`); } catch {}

  const rowStmt = db.prepare('SELECT * FROM categories WHERE slug = ?');
  const insNode = db.prepare(
    `INSERT INTO categories (id, name, slug, description, parent_id, image, image_source, sort_order, is_featured)
     VALUES (?, ?, ?, ?, ?, '', '', ?, 0)`,
  );
  const setName = db.prepare('UPDATE categories SET name = ? WHERE id = ? AND name != ?');
  const setParent = db.prepare('UPDATE categories SET parent_id = ? WHERE id = ? AND parent_id IS NOT ?');
  const setSort = db.prepare('UPDATE categories SET sort_order = ? WHERE id = ? AND sort_order != ?');
  const setDescIfEmpty = db.prepare("UPDATE categories SET description = ? WHERE id = ? AND (description IS NULL OR description = '')");

  // ── 1. The anchor: level-0 storage root, parentless, behind the depts ──
  let anchor = rowStmt.get(PARKED_ANCHOR) as any;
  if (!anchor) {
    insNode.run(uuid(), 'Legacy Storage (Parked)', PARKED_ANCHOR, 'Retired legacy categories kept with their chains intact. Never routed, never rendered.', null, 16);
    anchor = rowStmt.get(PARKED_ANCHOR) as any;
  } else if ((anchor.sort_order ?? 0) < 16) {
    setSort.run(16, anchor.id, 16);
  }

  // ── 2. Adopt-or-create the 451 plan nodes (levels ascending) ───────────
  const slugById = new Map(TAXONOMY_V1.map((n) => [n.id, n.slug]));
  const planIdBySlug = new Map<string, string>();
  let created = 0;
  let adopted = 0;
  let relabelled = 0;
  let rehomed = 0;
  for (const level of [1, 2, 3]) {
    for (const n of TAXONOMY_V1) {
      if (n.level !== level) continue;
      const parentId = level === 1 ? null : planIdBySlug.get(slugById.get(n.parent)!)!;
      if (parentId === undefined && level !== 1) {
        // unreachable: the generator proves parent-before-child in file order
        throw new Error(`[category-taxonomy] plan parent missing for ${n.slug}`);
      }
      const existing = rowStmt.get(n.slug) as any;
      if (!existing) {
        const id = uuid();
        insNode.run(id, n.name, n.slug, n.description, parentId, n.sort);
        planIdBySlug.set(n.slug, id);
        created++;
      } else {
        planIdBySlug.set(n.slug, existing.id);
        if (existing.name !== n.name) { setName.run(n.name, existing.id, n.name); relabelled++; }
        if (existing.parent_id !== parentId) { setParent.run(parentId, existing.id, parentId); rehomed++; }
        if (existing.sort_order !== n.sort) setSort.run(n.sort, existing.id, n.sort);
        if (!existing.description && n.description) setDescIfEmpty.run(n.description, existing.id);
        adopted++;
      }
    }
  }
  console.log(
    `[category-taxonomy] AS-1 adopt: created ${created}, adopted ${adopted} / 451 plan nodes` +
    ` (relabelled ${relabelled}, rehomed ${rehomed})`,
  );

  // ── 3. Park every non-plan row whose parent is a plan node or nothing ──
  // One parent-pointer edit per subtree ROOT; chains under non-plan parents
  // ride along untouched (zero leaf re-parenting). Nothing is deleted.
  const planIds = new Set(planIdBySlug.values());
  const allRows = db.prepare('SELECT id, slug, parent_id FROM categories').all() as any[];
  const moved: string[] = [];
  for (const r of allRows) {
    if (r.slug === PARKED_ANCHOR) continue;
    if (planIdBySlug.has(r.slug)) continue;
    if (r.parent_id === null || planIds.has(r.parent_id)) {
      if (r.parent_id !== anchor.id) {
        setParent.run(anchor.id, r.id, anchor.id);
        moved.push(r.slug);
      }
    }
  }

  // ── 4. The baby-fold: 21 baby children reparented 1:1 onto the extension ─
  const fashionId = planIdBySlug.get('fashion')!;
  const fashionL2Sorts = TAXONOMY_V1.filter((n) => n.level === 2 && slugById.get(n.parent) === 'fashion').map((n) => n.sort);
  const extSort = Math.max(...fashionL2Sorts) + 1;
  const babySlugs = FASHION_CHILDREN.filter((c) => c.parent === 'baby' && !planIdBySlug.has(c.slug)).map((c) => c.slug);
  const babyRows = babySlugs.map((s) => rowStmt.get(s) as any).filter(Boolean);
  let babyExt = rowStmt.get(BABY_EXTENSION.slug) as any;
  if (babyRows.length > 0 || babyExt) {
    if (!babyExt) {
      insNode.run(uuid(), BABY_EXTENSION.name, BABY_EXTENSION.slug, '', fashionId, extSort);
      babyExt = rowStmt.get(BABY_EXTENSION.slug) as any;
    } else {
      // value-guarded: lands under fashion at the trailing L2 sort if drifted
      if (babyExt.parent_id !== fashionId) setParent.run(fashionId, babyExt.id, fashionId);
      if (babyExt.sort_order !== extSort) setSort.run(extSort, babyExt.id, extSort);
      if (babyExt.name !== BABY_EXTENSION.name) setName.run(BABY_EXTENSION.name, babyExt.id, BABY_EXTENSION.name);
    }
    let folded = 0;
    for (const r of babyRows) {
      if (r.parent_id !== babyExt.id) { setParent.run(babyExt.id, r.id, babyExt.id); folded++; }
    }
    if (folded) console.log(`[category-taxonomy] AS-1 baby-fold: ${folded} children → fashion/${BABY_EXTENSION.slug}`);
  }

  // ── 5. Printed fate table: every park with its static 301 ──────────────
  if (moved.length) {
    console.log(`[category-taxonomy] AS-1 park: ${moved.length} subtree roots → ${PARKED_ANCHOR}`);
    for (const slug of moved) {
      const fate = lookupCategoryRedirect('/category/' + slug);
      console.log(`[category-taxonomy]   park+301: /category/${slug} → ${fate ?? '*** TABLE MISS (owner-held / resolve pending) ***'}`);
    }
  }
  const driftRows = ['luxury-beauty', 'luggage-bags'].map((s) => ({ s, present: !!rowStmt.get(s) }));
  for (const d of driftRows) {
    // Present rows park like any legacy row; absent rows are never created.
    console.log(`[category-taxonomy] AS-1 drift: ${d.s} ${d.present ? 'exists → parked (never resurrected to a main)' : 'absent (never resurrected)'}`);
  }

  // ── 6. Heroes: bytes before records ────────────────────────────────────
  const IMG_DIR = path.join('public', 'images', 'categories');
  const hasFile = (slug: string) => fs.existsSync(path.join(IMG_DIR, slug + '.jpg'));
  const setImage = db.prepare("UPDATE categories SET image = ? WHERE slug = ? AND (image IS NULL OR image = '')");
  const ensureSource = db.prepare('SELECT image_source FROM categories WHERE slug = ?');
  const setSource = db.prepare("UPDATE categories SET image_source = ? WHERE id = ? AND image_source IS NOT ?");
  const ensureSourceFor = (slug: string, id: string) => {
    if ((ensureSource.get(slug) as any)?.image_source !== 'owner-generated') {
      setSource.run('owner-generated', id, 'owner-generated');
    }
  };
  const wired: string[] = [];
  // 6a. File-backed plan pass: exactly the on-disk plan heroes. fashion's
  // hold is RELEASED by the owner's upload (bytes land → wired, no name carve-out).
  for (const n of TAXONOMY_V1) {
    if (!hasFile(n.slug)) continue;
    const row = rowStmt.get(n.slug) as any;
    if (!row) continue;
    // Value-guarded provenance: a row that keeps its OWN (owner-managed) image
    // must not be relabelled owner-generated by a pass that wrote nothing.
    const res = setImage.run(`/images/categories/${n.slug}.jpg`, n.slug);
    if (res.changes) ensureSourceFor(n.slug, row.id);
    wired.push(n.slug);
  }
  // 6b. Cohort jpgs → their CSV route-mapped nodes (Q2 ruling).
  for (const [jpg, node] of COHORT_HEROES) {
    if (!hasFile(jpg)) continue;
    const row = rowStmt.get(node) as any;
    if (!row) continue;
    setImage.run(`/images/categories/${jpg}.jpg`, node);
    ensureSourceFor(node, row.id);
    wired.push(`${node}←${jpg}.jpg`);
  }
  // 6c. baby.jpg → the extension node (file name kept in a variable — AM5's
  // no-literal-image-path law: the ONLY lawful image writer shape is the
  // template, no hardcoded map literal anywhere in src/).
  const BABY_HERO_FILE = 'baby';
  if (babyExt && hasFile(BABY_HERO_FILE)) {
    setImage.run(`/images/categories/${BABY_HERO_FILE}.jpg`, BABY_EXTENSION.slug);
    ensureSourceFor(BABY_EXTENSION.slug, babyExt.id);
    wired.push(`${BABY_EXTENSION.slug}←baby.jpg`);
  }
  // 6d. AK legacy child banners (parked legacy rows keep their art).
  for (const l of LEGACY_CHILDREN) {
    setImage.run(`/images/categories/${l.file}`, l.slug);
    const row = rowStmt.get(l.slug) as any;
    if (row) ensureSourceFor(l.slug, row.id);
  }
  // 6e. AR cohort-row heroes (the parked rows keep the value-guarded mirror
  // of the AJ main-image shape — men.jpg etc. on the cohort rows themselves).
  for (const [jpg] of COHORT_HEROES) {
    if (!hasFile(jpg)) continue;
    const row = rowStmt.get(jpg) as any;
    if (!row) continue;
    setImage.run(`/images/categories/${jpg}.jpg`, jpg);
    ensureSourceFor(jpg, row.id);
  }
  if (wired.length) console.log(`[category-taxonomy] AS-1 heroes wired: ${wired.join(', ')}`);

  // 6f. L3 wave tiles: bytes before records. These ship as
  // public/images/categories/alaya-insider-category-<dept>-<slug>.webp, but
  // their slug→file map lived only in one machine's database — a fresh clone or
  // a deploy carried the bytes and rendered no leaf art. Derive the map from
  // the bytes: a tile belongs to the unique LEAF whose slug is the longest
  // suffix of the filename stem. Parents are never matched here; a parent's art
  // is its own ruling (see AM record/retire below, and the retired travel rows).
  const TILE_PREFIX = 'alaya-insider-category-';
  const tileFiles = fs.existsSync(IMG_DIR)
    ? fs.readdirSync(IMG_DIR).filter((f) => f.startsWith(TILE_PREFIX) && f.endsWith('.webp')).sort()
    : [];
  const leafSlugs = (db.prepare(
    'SELECT slug FROM categories WHERE id NOT IN (SELECT parent_id FROM categories WHERE parent_id IS NOT NULL)',
  ).all() as any[]).map((r) => r.slug as string).sort((a, b) => b.length - a.length);
  // A tile is Pexels-licensed stock, so its record is supplier-permissioned —
  // one of IMAGE_SOURCES, and never owner-generated: no owner bytes are claimed,
  // and the empty-source state that the provenance law calls a gap gets closed.
  const tileRow = db.prepare('SELECT image, image_source FROM categories WHERE slug = ?');
  const setTileSource = db.prepare(
    "UPDATE categories SET image_source = 'supplier-permissioned' WHERE slug = ? AND (image_source IS NULL OR image_source = '')",
  );
  let tileRows = 0;
  for (const file of tileFiles) {
    const stem = file.slice(TILE_PREFIX.length, -'.webp'.length);
    const match = leafSlugs.filter((s) => stem === s || stem.endsWith('-' + s));
    if (!match.length) continue;
    if (match.length > 1 && match[0].length === match[1].length) continue; // ambiguous — never guess
    const tilePath = '/images/categories/' + file;
    const res = setImage.run(tilePath, match[0]);
    if (res.changes) tileRows++;
    // Stamp only rows that actually carry this tile — a row keeping its owner
    // .jpg (6a) or a retired value must not be relabelled as supplier-permissioned.
    const cur = tileRow.get(match[0]) as any;
    if (cur && cur.image === tilePath) setTileSource.run(match[0]);
  }
  if (tileRows) console.log(`[category-taxonomy] L3 tiles: ${tileRows} leaf rows took their art from public/images/categories`);

  // 6g. Owner-uploaded node art for the parent rows 6f never matches. Waves 1-2
  // shipped one card per category (`alyNNNNN-<slug>-category-card.webp`) and
  // every department has a `<slug>.webp` banner; 6a only looks for a `.jpg`
  // hero, so those bytes sat on disk while the parent rows rendered blank.
  // Same bytes-before-records rule: an empty row takes its own file, an
  // owner-set image is never overwritten, parked legacy rows are not touched.
  const nodeFiles = fs.existsSync(IMG_DIR) ? fs.readdirSync(IMG_DIR) : [];
  const nodeFileSet = new Set(nodeFiles);
  const coveredBy = (slug: string) => {
    const card = nodeFiles.find((f) => f.endsWith(`-${slug}-category-card.webp`));
    const banner = nodeFiles.find((f) => f.endsWith(`-${slug}-department-banner.webp`));
    return [card, `${slug}.webp`, banner, `${slug}.jpg`].find((f): f is string => !!f && nodeFileSet.has(f));
  };
  const parentWired: string[] = [];
  for (const n of TAXONOMY_V1) {
    const row = rowStmt.get(n.slug) as any;
    if (!row || (row.image && String(row.image).trim())) continue;
    const file = coveredBy(n.slug);
    if (!file) continue;
    const res = setImage.run('/images/categories/' + file, n.slug);
    if (res.changes) {
      parentWired.push(n.slug);
      ensureSourceFor(n.slug, row.id);
    }
  }
  if (parentWired.length) {
    console.log(`[category-taxonomy] node art: ${parentWired.length} parent rows took their own uploaded file`);
  }

  // 6h. Owner review sets (2026-11-18/19): Fashion & Apparel, Electronics &
  // Computing, Appliances & Climate, Beauty & Personal Care, Health &
  // Wellness, Home/Toys/Sports, Automotive, Collectibles, Party, Garden,
  // Travel, Arts/Crafts/Sewing and Tools/Home-Improvement/Industrial. Sets
  // after Beauty/Health were uploaded flat (no department folder), so a
  // set with no `dir` resolves under IMG_DIR itself. Each accepted node asset is pinned by
  // stable node id AND SHA-256, so only the exact reviewed bytes ever wire.
  // Prior art was provisional (supplier tiles on the leaves, pre-plan
  // department/cohort jpgs, and earlier flat alyNNNNN-* uploads for the same
  // node), so this pass supersedes exactly those recognised values. A value it
  // does not recognise is owner-managed: preserved and printed as HELD.
  // Fashion's two gated nodes (ALY00089 illustration, ALY00097 photograph) are
  // absent from its manifest — their rows are never touched until approval.
  const planNodeById = new Map(TAXONOMY_V1.map((n) => [n.id, n]));
  const cohortStemByNode = new Map(COHORT_HEROES.map(([stem, node]) => [node, stem]));
  const setRowImage = db.prepare('UPDATE categories SET image = ? WHERE slug = ?');
  // Column census for the 902-image package pass (6i). Two of its three columns
  // arrive as ALTER TABLE migrations, and some suites build a bare v1 categories
  // table and call this pass directly — read the census ONCE and let 6i degrade
  // to the single legacy image column there instead of throwing mid-reconcile.
  const categoryColumns = new Set(
    (db.prepare('PRAGMA table_info(categories)').all() as any[]).map((c) => String(c.name)),
  );
  const rowImageStmt = db.prepare('SELECT image FROM categories WHERE slug = ?');
  const rowPackageArtStmt = categoryColumns.has('card_image')
    ? db.prepare('SELECT image, card_image, banner_image FROM categories WHERE slug = ?')
    : null;
  const isPriorManagedArt = (slug: string, id: string, current: string) => {
    if (!current) return true;
    const ownStem = cohortStemByNode.get(slug) ?? slug;
    if (current === `/images/categories/${ownStem}.jpg`) return true;
    if (current === `/images/categories/${slug}.jpg`) return true;
    if (current === `/images/categories/${slug}.webp`) return true;
    // A supplier tile already published for THIS node (never another node's).
    if (current.startsWith('/images/categories/alaya-insider-category-') && current.endsWith(`-${slug}.webp`)) {
      return true;
    }
    // An earlier package file for THIS node (flat or in a department folder) —
    // the flat alyNNNNN-* set predates the department folders.
    const prior = current.match(/^\/images\/categories\/(?:[a-z-]+\/)?aly(\d{5})-/);
    return !!prior && `ALY${prior[1]}` === id;
  };
  const REVIEW_SETS: { label: string; dept: string; dir?: string; art: { id: string; file: string; sha256: string }[] }[] = [
    { label: 'fashion', dept: 'Fashion & Apparel', dir: 'fashion', art: FASHION_REVIEW_ART },
    { label: 'electronics', dept: 'Electronics & Computing', dir: 'electronics', art: ELECTRONICS_REVIEW_ART },
    { label: 'appliances', dept: 'Appliances & Climate', dir: 'home-appliances', art: APPLIANCES_REVIEW_ART },
    { label: 'beauty', dept: 'Beauty & Personal Care', dir: 'beauty', art: BEAUTY_REVIEW_ART },
    { label: 'health', dept: 'Health & Wellness', dir: 'health-wellness', art: HEALTH_REVIEW_ART },
    { label: 'home', dept: 'Home, Furniture & Kitchen', dir: 'home-kitchen', art: HOME_REVIEW_ART },
    { label: 'toys', dept: 'Toys & Games', dir: 'toys-games', art: TOYS_REVIEW_ART },
    { label: 'sports', dept: 'Sports & Outdoors', dir: 'sports-fitness-outdoors', art: SPORTS_REVIEW_ART },
    { label: 'automotive', dept: 'Automotive & Mobility', dir: 'automotive-mobility', art: AUTOMOTIVE_REVIEW_ART },
    { label: 'collectibles', dept: 'Collectibles, Art & Handmade', dir: 'collectibles-art-handmade', art: COLLECTIBLES_REVIEW_ART },
    { label: 'party', dept: 'Party, Seasonal & Gifts', dir: 'party-seasonal-gifts', art: PARTY_REVIEW_ART },
    { label: 'lawn-garden', dept: 'Garden, Patio & Outdoor Living', dir: 'lawn-garden', art: LAWN_GARDEN_REVIEW_ART },
    { label: 'travel', dept: 'Luggage & Travel', dir: 'travel', art: TRAVEL_REVIEW_ART },
    { label: 'arts-crafts-sewing', dept: 'Arts, Crafts & Sewing', dir: 'arts-crafts-sewing', art: ARTS_CRAFTS_SEWING_REVIEW_ART },
    { label: 'tools-home-improvement-industrial', dept: 'Tools, Home Improvement & Industrial', dir: 'tools-home-improvement-industrial', art: TOOLS_HOME_IMPROVEMENT_INDUSTRIAL_REVIEW_ART },
  ];
  for (const set of REVIEW_SETS) {
    const artDir = set.dir ? path.join(IMG_DIR, set.dir) : IMG_DIR;
    let wired = 0;
    const held: string[] = [];
    for (const art of set.art) {
      const node = planNodeById.get(art.id);
      if (!node || node.dept !== set.dept) continue;
      const file = path.join(artDir, art.file);
      if (!fs.existsSync(file)) continue;
      const digest = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
      if (digest !== art.sha256) {
        held.push(`${node.slug} (hash mismatch)`);
        continue;
      }
      const row = rowStmt.get(node.slug) as any;
      if (!row) continue;
      const next = `/images/categories/` + (set.dir ? `${set.dir}/` : '') + art.file;
      const current = String((rowImageStmt.get(node.slug) as any)?.image ?? '').trim();
      if (current === next) continue;
      if (!isPriorManagedArt(node.slug, art.id, current)) {
        held.push(`${node.slug} (owner-set)`);
        continue;
      }
      setRowImage.run(next, node.slug);
      ensureSourceFor(node.slug, row.id);
      wired++;
    }
    if (wired) {
      console.log(`[category-taxonomy] ${set.label} review art: ${wired} rows wired to verified package bytes`);
    }
    if (held.length) {
      console.warn(`[category-taxonomy] ${set.label} review art HELD (owner-managed, not overwritten): ${held.join(', ')}`);
    }
  }

  // ── 6i. THE 902-IMAGE PACKAGE (owner, 2026-11-21) ──────────────────────
  // The owner's batch spec gives every one of the 451 taxonomy nodes TWO
  // images: a standard image (4:3 for departments/categories, 1:1 for
  // subcategories) and a wide banner (3:1 / 4:1). The spec's own save_path is
  // per-department, so the paths in the generated manifest already carry the
  // site's standard layout.
  //
  // This pass runs LAST among the art passes and is bytes-first in both
  // directions: a path is wired ONLY when its file exists, so an in-progress
  // render run leaves the node's previous art exactly as it was, and a finished
  // node takes the new bytes over any earlier value (the owner's full
  // re-render supersedes the provisional art the passes above installed).
  //
  //   image        ← the standard/card image (the legacy single-image column
  //                  every existing consumer reads)
  //   card_image   ← the same card image, named for the homepage department
  //                  grid, which wants the standard crop explicitly
  //   banner_image ← the wide banner, preferred by the category page header
  // Provenance is NOT written here: an owner-managed row keeps its recorded
  // source (the `sourceIsPackage` guard below decides, and ensureSourceFor
  // stamps only art the package itself owns).
  const setPackageArt = categoryColumns.has('card_image') && categoryColumns.has('banner_image')
    ? db.prepare('UPDATE categories SET image = ?, card_image = ?, banner_image = ? WHERE slug = ?')
    : null;
  const pkgRow = db.prepare('SELECT id FROM categories WHERE slug = ?');
  let pkgWired = 0;
  const pkgPartialArt: string[] = [];
  for (const art of NODE_ART) {
    if (!setPackageArt) break;
    const node = planNodeById.get(art.id);
    if (!node) continue;
    const row = pkgRow.get(node.slug) as any;
    if (!row) continue;
    const cardOnDisk = fs.existsSync(path.join('public', art.card));
    const bannerOnDisk = fs.existsSync(path.join('public', art.banner));
    if (!cardOnDisk && !bannerOnDisk) continue;
    const current = (rowPackageArtStmt!.get(node.slug) as any) ?? {};
    const nextCard = cardOnDisk ? art.card : current.card_image || '';
    const nextBanner = bannerOnDisk ? art.banner : current.banner_image || '';
    const nextStandard = cardOnDisk ? art.card : current.image || '';
    if (!nextCard && !nextBanner) continue;
    // The owner's standing law: an image the pipeline does not recognise is
    // OWNER-MANAGED and is never overwritten. The package's own paths and the
    // prior art passes recognise themselves; anything else (an admin upload)
    // keeps `image` and only gains the card/banner columns.
    // Recognised = the package's own paths, or the art the passes above could
    // have installed for this node. `image` is the ONLY column an owner upload
    // touches, so the card/banner columns never cast that vote: they hold the
    // package's paths by construction and would launder a custom image.
    const curStandard = String(current.image || '').trim();
    const sourceIsPackage = curStandard === art.card
      || curStandard === art.banner
      || isPriorManagedArt(node.slug, art.id, curStandard);
    const writeStandard = sourceIsPackage ? nextStandard : String(current.image || '');
    setPackageArt.run(writeStandard, nextCard, nextBanner, node.slug);
    // Provenance follows the OWNER's value: an owner-managed image keeps its
    // recorded source (owner-photographed etc.); only art the package itself
    // installed is stamped owner-generated.
    if (sourceIsPackage) ensureSourceFor(node.slug, row.id);
    pkgWired++;
    if (cardOnDisk !== bannerOnDisk) {
      pkgPartialArt.push(`${node.slug} (${cardOnDisk ? 'card only' : 'banner only'})`);
    }
  }
  if (pkgWired) {
    console.log(`[category-taxonomy] 902-image package: ${pkgWired} nodes wired from package bytes`);
  }
  if (pkgPartialArt.length) {
    console.log(`[category-taxonomy] 902-image package partial (other half not rendered yet): ${pkgPartialArt.join(', ')}`);
  }

  // ── 7. AM record/retire (value-guarded; RECORD skips plan nodes) ───────
  const recordSource = db.prepare(
    "UPDATE categories SET image_source = 'owner-generated' WHERE slug = ? AND (image_source IS NULL OR image_source = '')",
  );
  const retireImage = db.prepare(
    "UPDATE categories SET image = '', image_source = '' WHERE slug = ? AND (image IS NULL OR image = ?)",
  );
  for (const slug of AM_RECORD) {
    if (planIdBySlug.has(slug)) continue; // AS-1: plan nodes' provenance is the file-backed pass (fashion held by name)
    recordSource.run(slug);
  }
  for (const slug of AM_RETIRE) {
    retireImage.run(slug, `/images/categories/${slug}.jpg`);
  }
}
