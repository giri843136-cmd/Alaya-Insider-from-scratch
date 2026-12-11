/**
 * THE 21 DEMO PRODUCTS — what they are, and how they are retired.
 *
 * Owner (2026-12-11): "delete that 20 products and complete all the things".
 *
 * WHAT THEY ACTUALLY ARE, measured: the seed catalogue holds 21 demonstration
 * rows — Bang & Olufsen, Muji, Aesop, Le Creuset, Away — with prices in USD and
 * no real sourcing. They are the ONLY illustrated products in a 57,636-row
 * catalogue ("productsWithImages: 20"), and the only members the three curated
 * collections ever had. So this is not a cosmetic cleanup: retiring them is what
 * makes the collections refill from the real catalogue instead of pointing at
 * demo stock.
 *
 * WHY THIS IS A NAMED LIST AND NOT A QUERY
 * ----------------------------------------
 * "Delete products that look like demos" is not an operation anyone should be
 * able to run. This file names exactly the slugs the seed ships with, and
 * `previewDemoRetirement()` only ever returns rows that BOTH match one of those
 * slugs AND are unsourced (no supplier/import provenance). A real product that
 * later happens to share a name is never touched.
 *
 * RETIREMENT USES THE EXISTING PURGE, which is already gated: explicit ids,
 * an explicit acknowledgement, a tombstone that keeps the URL answering 410, and
 * collection references removed. This module adds no second delete path.
 */

/**
 * The demonstration catalogue's slugs, verbatim from `data/seed/catalogue.json`.
 * Keep this list in step with that file: it is the definition of "demo stock".
 */
export const DEMO_PRODUCT_SLUGS: readonly string[] = [
  'bang-olufsen-beosound-a1',
  'muji-ultrasonic-humidifier',
  'le-creuset-salt-pepper-mills',
  'bang-olufsen-beoplay-ex',
  'le-creuset-dutch-oven',
  'muji-travel-organizer-set',
  'le-creuset-skillet',
  'aesop-resurrection-hand-wash',
  'muji-cotton-bed-sheets',
  'aesop-geranium-body-cleanser',
  'aesop-parsley-seed-cleanser',
  'aesop-reverence-hand-balm',
  'away-toiletry-bag',
  'bang-olufsen-beoplay-h95',
  'muji-aroma-diffuser',
  'away-carry-on',
  'muji-stainless-steel-tumbler',
  'le-creuset-stoneware-mug',
  'muji-led-desk-lamp',
  'away-everywhere-bag',
  'kenhao-67w-3-port-car-charger-dual-usb-c-and-usb-a',
];

export type DemoRow = {
  id: string;
  slug: string;
  name: string;
  status: string;
  hasRealProvenance: boolean;
};

export type DemoPreview = {
  /** Rows that are demo stock AND unsourced — these are what a retirement deletes. */
  removable: DemoRow[];
  /** Demo slugs that are now a REAL sourced product; never deleted. */
  keptBecauseSourced: DemoRow[];
  /** Demo slugs no longer in the catalogue. */
  alreadyGone: string[];
  /** Collections that would lose their last members. */
  collectionImpact: Array<{ slug: string; remaining: number }>;
  /** True when retiring these would leave the catalogue with nothing illustrated. */
  leavesNoImages: boolean;
};

/** Provenance that means "this is not demo stock, whatever its slug says". */
function isSourced(row: { sync_source?: string | null; image_source?: string | null; sku?: string | null }): boolean {
  const sync = (row.sync_source ?? '').trim();
  const image = (row.image_source ?? '').trim();
  return Boolean(sync) || Boolean(image && image !== 'demo');
}

/**
 * Work out exactly what a retirement would do, without doing it.
 *
 * Reads only. The caller decides; the owner sees this before anything is deleted.
 */
export function previewDemoRetirement(db: any): DemoPreview {
  const placeholders = DEMO_PRODUCT_SLUGS.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT id, slug, name, status, deleted_at, sync_source, image_source, sku
         FROM products WHERE slug IN (${placeholders})`,
    )
    .all(...DEMO_PRODUCT_SLUGS) as Array<DemoRow & {
    deleted_at?: string | null;
    sync_source?: string | null;
    image_source?: string | null;
    sku?: string | null;
  }>;

  const live = rows.filter((r) => !r.deleted_at);
  const removable: DemoRow[] = [];
  const keptBecauseSourced: DemoRow[] = [];
  for (const r of live) {
    const mapped: DemoRow = {
      id: r.id,
      slug: r.slug,
      name: r.name,
      status: r.status,
      hasRealProvenance: isSourced(r),
    };
    if (mapped.hasRealProvenance) keptBecauseSourced.push(mapped);
    else removable.push(mapped);
  }

  const found = new Set(live.map((r) => r.slug));
  const alreadyGone = DEMO_PRODUCT_SLUGS.filter((s) => !found.has(s));

  // Which collections lose their last members if these go?
  const collectionImpact: Array<{ slug: string; remaining: number }> = [];
  if (removable.length) {
    const ids = removable.map((r) => r.id);
    const collections = db
      .prepare(
        `SELECT c.slug AS slug, COUNT(p.id) AS remaining
           FROM collections c
           LEFT JOIN collection_products cp ON cp.collection_id = c.id
           LEFT JOIN products p ON p.id = cp.product_id
                AND p.deleted_at IS NULL AND p.status = 'published'
                AND p.id NOT IN (${ids.map(() => '?').join(',')})
          GROUP BY c.id`,
      )
      .all(...ids) as Array<{ slug: string; remaining: number }>;
    for (const c of collections) {
      if (Number(c.remaining) === 0) collectionImpact.push({ slug: c.slug, remaining: 0 });
    }
  }

  // Would the catalogue be left with no picture at all? Measured, not assumed.
  const removableIds = removable.map((r) => r.id);
  const otherIllustrated = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) AS n FROM products
            WHERE deleted_at IS NULL
              AND (COALESCE(primary_image,'') <> '' OR COALESCE(gallery_images,'[]') NOT IN ('','[]'))
              ${removableIds.length ? `AND id NOT IN (${removableIds.map(() => '?').join(',')})` : ''}`,
        )
        .get(...removableIds) as { n: number }
    )?.n ?? 0,
  );

  return {
    removable,
    keptBecauseSourced,
    alreadyGone,
    collectionImpact,
    leavesNoImages: removable.length > 0 && otherIllustrated === 0,
  };
}
