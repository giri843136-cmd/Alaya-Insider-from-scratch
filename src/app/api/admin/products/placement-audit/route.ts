import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import getDb from '@/lib/db';
import { invalidateContent } from '@/lib/revalidate';
import { judgePlacement } from '@/lib/placement-guard';
import type { TaxonomyNode } from '@/lib/admin-product-taxonomy';

/**
 * WHICH PRODUCTS SIT IN A DEPARTMENT THEIR OWN NAME CONTRADICTS?
 *
 * Owner (2026-12-11): "some products are placed in wrong department". The
 * supplier feed files adult garments under "Girls' & Boys' Clothing" and
 * children's garments under Women's/Men's Wardrobe, in bulk. Until now nothing
 * in the panel showed him which rows those were.
 *
 *   GET  /api/admin/products/placement-audit
 *        → counts + a bounded sample, read-only, nothing changed
 *   POST /api/admin/products/placement-audit  { ids?, confirm: 'move' }
 *        → moves the named rows (or every audited row when `ids` is omitted)
 *          into the branch their name states.
 *
 * SAFETY, in the order it matters:
 *   - READ FIRST. The audit never writes. The fix only runs when the caller
 *     sends `confirm: 'move'`, so a GET can never change the catalogue.
 *   - ONLY WHAT THE NAME PROVES. `judgePlacement` returns a target only when the
 *     owner's taxonomy already has the branch AND the name states an audience.
 *     A unisex product, a "Junior Towel", or a missing branch produces no move.
 *   - NOTHING IS CREATED. No category is ever inserted here.
 *   - EXPLICIT. The response lists every row it will move, with the word from
 *     the name that justified it, so the choice is inspectable afterwards.
 *   - BOUNDED. One call moves at most MOVE_LIMIT rows and says how many remain,
 *     so a large catalogue cannot be rewritten in a single unreviewable step.
 */

const SAMPLE_LIMIT = 200;
const MOVE_LIMIT = 500;

type Row = {
  id: string;
  name: string;
  slug: string;
  category_id: string | null;
  subcategory_id: string | null;
};

type Finding = {
  id: string;
  slug: string;
  name: string;
  evidence: string;
  from: string;
  to: string;
  targetCategoryId: string;
  targetSubcategoryId: string | null;
};

function taxonomy(db: ReturnType<typeof getDb>): TaxonomyNode[] {
  return db
    .prepare('SELECT id, name, parent_id, slug FROM categories')
    .all() as TaxonomyNode[];
}

function labelOf(id: string | null, byId: Map<string, TaxonomyNode>): string {
  if (!id) return '(none)';
  const node = byId.get(id);
  if (!node) return '(unknown)';
  const parent = node.parent_id ? byId.get(node.parent_id) : undefined;
  return parent ? `${parent.name} > ${node.name}` : node.name;
}

/**
 * Walk the LIVE catalogue and judge each row. Deliberately scans the whole
 * published set: a sample would report "12 found" on a catalogue with hundreds,
 * which is the kind of half-answer that made the image audit useless.
 */
function audit(db: ReturnType<typeof getDb>): { findings: Finding[]; scanned: number } {
  const nodes = taxonomy(db);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const rows = db
    .prepare(
      `SELECT id, name, slug, category_id, subcategory_id
         FROM products
        WHERE deleted_at IS NULL
        ORDER BY id`,
    )
    .all() as Row[];

  const findings: Finding[] = [];
  for (const row of rows) {
    const v = judgePlacement(row.name, row.category_id, row.subcategory_id, nodes);
    if (!v.misplaced || !v.targetCategoryId) continue;
    findings.push({
      id: row.id,
      slug: row.slug,
      name: row.name,
      evidence: v.evidence,
      from: labelOf(row.category_id, byId),
      to: labelOf(v.targetCategoryId, byId) + (v.targetSubcategoryId ? ` > ${byId.get(v.targetSubcategoryId)?.name ?? ''}` : ''),
      targetCategoryId: v.targetCategoryId,
      targetSubcategoryId: v.targetSubcategoryId,
    });
  }
  return { findings, scanned: rows.length };
}

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products || user.permissions.products_content)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let result: { findings: Finding[]; scanned: number };
  try {
    result = audit(getDb());
  } catch (error: any) {
    return NextResponse.json({ error: `the audit could not read the catalogue: ${String(error?.message ?? error).slice(0, 200)}` }, { status: 500 });
  }

  // Group by the move itself, so the panel can say "2,068 adult garments are in
  // the kids branch" rather than making the owner read 500 rows to find out.
  const moves = new Map<string, number>();
  for (const f of result.findings) moves.set(`${f.from} → ${f.to}`, (moves.get(`${f.from} → ${f.to}`) || 0) + 1);

  return NextResponse.json({
    scanned: result.scanned,
    misplaced: result.findings.length,
    totalMoves: [...moves.values()].reduce((a, b) => a + b, 0),
    moves: [...moves.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([move, count]) => ({ move, count })),
    sample: result.findings.slice(0, SAMPLE_LIMIT),
    sampleTruncated: result.findings.length > SAMPLE_LIMIT,
    note: 'Read-only. Nothing is changed here. POST { confirm: "move" } to apply the named moves.',
  });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !user.permissions.all) {
    // Moving catalogue rows is an `all`-permission action, like purge.
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    /* an empty body is refused below, by the confirmation check */
  }
  if (body?.confirm !== 'move') {
    return NextResponse.json(
      { error: 'Refused: moving products requires an explicit { "confirm": "move" }.' },
      { status: 400 },
    );
  }

  const db = getDb();
  const { findings } = audit(db);
  const wanted: string[] | null = Array.isArray(body?.ids) && body.ids.length
    ? body.ids.map(String)
    : null;
  const selected = wanted
    ? findings.filter((f) => wanted.includes(f.id))
    : findings;

  if (wanted && selected.length !== wanted.length) {
    const known = new Set(selected.map((f) => f.id));
    const unknown = wanted.filter((id) => !known.has(id));
    return NextResponse.json(
      {
        error: `${unknown.length} of the requested id(s) are not misplaced by this audit, so nothing was moved. Re-run the audit and use its ids.`,
        unknown,
      },
      { status: 400 },
    );
  }

  const batch = selected.slice(0, MOVE_LIMIT);
  const update = db.prepare(
    'UPDATE products SET category_id = ?, subcategory_id = ?, updated_at = datetime(\'now\') WHERE id = ?',
  );
  const applied: Finding[] = [];
  try {
    db.transaction(() => {
      for (const f of batch) {
        // Re-judged inside the transaction is unnecessary: `findings` was built
        // from the same connection moments ago, and only these two columns move.
        update.run(f.targetCategoryId, f.targetSubcategoryId, f.id);
        applied.push(f);
      }
    })();
  } catch (error: any) {
    return NextResponse.json(
      { error: `the move failed and was rolled back: ${String(error?.message ?? error).slice(0, 200)}` },
      { status: 500 },
    );
  }

  try {
    // A move changes which listing pages a product appears on, so both the
    // product and the category trees are dropped, not just the sitemap.
    invalidateContent('product');
    invalidateContent('category');
  } catch {
    /* a cache nudge must not turn a completed move into an error */
  }

  return NextResponse.json({
    moved: applied.length,
    remaining: selected.length - applied.length,
    moves: applied,
    ...(selected.length > applied.length
      ? { next: `Re-run POST { confirm: "move" } to move the remaining ${selected.length - applied.length}.` }
      : {}),
  });
}
