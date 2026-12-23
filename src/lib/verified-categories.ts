import type Database from 'better-sqlite3';
import { bumpCatalogueRevision } from './catalogue-revision';

// Reviewed 23 Dec 2026. The exact product slug AND original category must
// match. This is deliberately not a keyword classifier for future imports.
export const corrections = [
  ["jaypore-subhaga-brown-sheesham-wood-brass-decorative-box-mp000000032971399", "games-puzzles", "home-decor", "decor-styling"],
  ["pantaloons-junior-grey-polyester-earmuffs-mp000000024225580", "imaginative-role-play", "accessories-eyewear", "belts-scarves-hats"],
  ["westside-home-rust-geometric-embroidered-pouch-mp000000032206617", "games-puzzles", "organised-living", "baskets-bins-containers"],
  ["hazel-silver-stainless-steel-small-jewellery-box-set-of-1-mp000000012875613", "games-puzzles", "organised-living", "baskets-bins-containers"],
  ["de-maison-decor-multicolor-mdf-onyx-large-prism-box-jewellery-box-mp000000029432469", "games-puzzles", "organised-living", "baskets-bins-containers"],
  ["jaypore-subhaga-brown-sheesham-wood-decorative-box-mp000000032971356", "games-puzzles", "home-decor", "decor-styling"],
  ["puma-women-s-king-metallic-football-shoes-mp000000030705471", "team-racket-sports", "team-racket-sports", "football-soccer-basketball"],
  ["puma-glowing-red-king-pro-fg-ag-women-s-football-shoes-mp000000024937598", "team-racket-sports", "team-racket-sports", "football-soccer-basketball"],
  ["puma-silver-king-ultimate-fg-ag-women-s-football-shoes-mp000000024937586", "team-racket-sports", "team-racket-sports", "football-soccer-basketball"],
  ["wonderchef-select-mixer-grinder-750w-with-4-jar-black-1-5-l-mp000000024024600", "power-tools-tool-sets", "kitchen-appliances", "food-preparation-appliances"],
  ["borosil-400w-nutrifresh-mixer-grinder-2-polycarbonate-jars-purple-mp000000028844979", "power-tools-tool-sets", "kitchen-appliances", "food-preparation-appliances"],
  ["prestige-black-prisma-pro-750w-5-jars-mixer-grinder-6-super-efficient-blades-mp000000030735868", "power-tools-tool-sets", "kitchen-appliances", "food-preparation-appliances"],
  ["giordano-navy-logo-umbrella-mp000000022353781", "garden-decor-lighting", "travel-accessories-comfort", "umbrellas-weather-essentials"],
  ["inesis-unisex-khaki-micro-plus-profilter-sun-protection-golf-umbrella-mp000000029243579", "garden-decor-lighting", "travel-accessories-comfort", "umbrellas-weather-essentials"],
] as const;

export function repairCategories(db: Database.Database) {
  if (process.env.DB_BACKEND?.toLowerCase() === 'postgres') return 0;
  // Avoid taking a writer lock on subsequent process starts.
  const existing=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='catalogue_repairs_dec23'").get();
  if(existing && (db.prepare('SELECT COUNT(*) AS n FROM catalogue_repairs_dec23').get() as {n:number}).n===corrections.length)return 0;
  return db.transaction(() => {
    db.exec(`CREATE TABLE IF NOT EXISTS catalogue_repairs_dec23 (
      product_id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE,
      original_category TEXT NOT NULL, original_child TEXT,
      corrected_category TEXT NOT NULL, corrected_child TEXT NOT NULL,
      applied_at TEXT DEFAULT CURRENT_TIMESTAMP, restored_at TEXT
    )`);
    const record = db.prepare(`INSERT INTO catalogue_repairs_dec23
      (product_id,slug,original_category,original_child,corrected_category,corrected_child)
      SELECT p.id,p.slug,p.category_id,p.subcategory_id,target.id,child.id
      FROM products p JOIN categories old ON old.id=p.category_id
      JOIN categories target ON target.slug=? JOIN categories child ON child.parent_id=target.id AND child.slug=?
      WHERE p.slug=? AND old.slug=? AND p.status='published' AND p.deleted_at IS NULL
        AND (p.subcategory_id IS NULL OR p.subcategory_id='' OR p.subcategory_id IN
          (SELECT id FROM categories WHERE parent_id=old.id AND slug='tennis-pickleball-court-games'))
        AND NOT EXISTS (SELECT 1 FROM catalogue_repairs_dec23 r WHERE r.product_id=p.id OR r.slug=p.slug)`);
    const update = db.prepare(`UPDATE products SET (category_id, subcategory_id) =
      (SELECT corrected_category,corrected_child FROM catalogue_repairs_dec23 WHERE product_id=products.id)
      WHERE slug=? AND id IN (SELECT product_id FROM catalogue_repairs_dec23 WHERE slug=?)`);
    let changed=0;
    for (const [slug, from, to, child] of corrections) {
      if (!record.run(to,child,slug,from).changes) continue;
      if(update.run(slug,slug).changes!==1) throw new Error('Product classification changed concurrently');
      changed++;
    }
    if(changed) bumpCatalogueRevision(db);
    return changed;
  }).immediate();
}

// Operator rollback only. Keep the receipt so a restart cannot reapply the
// correction. Never overwrite an intervening manual reassignment.
export function restoreCategories(db: Database.Database) {
  return db.transaction(() => {
    const rows = db.prepare('SELECT * FROM catalogue_repairs_dec23 WHERE restored_at IS NULL').all() as Array<Record<string,string|null>>;
    let changed=0;
    for (const r of rows) {
      const result=db.prepare(`UPDATE products SET category_id=?,subcategory_id=?
        WHERE id=? AND slug=? AND category_id=? AND subcategory_id=? AND deleted_at IS NULL`)
        .run(r.original_category,r.original_child,r.product_id,r.slug,r.corrected_category,r.corrected_child);
      if (!result.changes) continue;
      db.prepare('UPDATE catalogue_repairs_dec23 SET restored_at=CURRENT_TIMESTAMP WHERE product_id=?').run(r.product_id);
      changed++;
    }
    if(changed)bumpCatalogueRevision(db);
    return changed;
  }).immediate();
}
