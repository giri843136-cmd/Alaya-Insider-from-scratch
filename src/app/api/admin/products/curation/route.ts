import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import { getAuthUser } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { buildCuration, curationCsv, type CurationRow } from '@/lib/curation';
import { storedSignals } from '@/lib/supplier-rank';

/**
 * THE CURATION DRAFT — which products have evidence of demand and which do not.
 *
 * A read: this route never changes a product. It returns the summary (so the
 * panel can show numbers a human can check) and the CSV (so the owner can read
 * every row before anything is published or deleted). Applying the draft is a
 * separate, deliberate step.
 */
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function authorized(user: Awaited<ReturnType<typeof getAuthUser>>) {
  return Boolean(user && (user.permissions.all || user.permissions.products));
}

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!authorized(user)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.id, p.slug, p.name, c.name AS category, p.current_price AS price, p.currency,
              p.primary_image, p.gallery_images, p.global_affiliate_url, p.why_we_recommend
         FROM products p
    LEFT JOIN categories c ON c.id = p.category_id
     ORDER BY p.name`,
    )
    .all() as CurationRow[];

  const report = buildCuration(rows, storedSignals());
  return NextResponse.json(
    {
      summary: report.summary,
      csv: curationCsv(report),
      generatedAt: new Date().toISOString(),
    },
    { status: 200, headers: { 'Cache-Control': 'no-store' } },
  );
}
