import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { escapeCsvCell } from '@/lib/csv-escape';

export const dynamic = 'force-dynamic';

const CSV_HEADERS = [
  'name',
  'slug',
  'sku',
  'status',
  'brand',
  'department',
  'category',
  'subcategory',
  'primary_image',
  'short_description',
  'global_active',
  'global_market_scope',
  'global_affiliate_url',
  'india_active',
  'india_affiliate_url',
  'us_affiliate_url',
  'click_count',
] as const;

export async function GET(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.products)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const db = getDb();
  const statusParam = new URL(req.url).searchParams.get('status') || '';
  const allowedStatus = new Set(['draft', 'in_review', 'ready', 'published', 'archived', 'out_of_stock', 'expired']);

  const where =
    statusParam === 'archived'
      ? 'p.deleted_at IS NOT NULL'
      : allowedStatus.has(statusParam)
        ? 'p.deleted_at IS NULL AND p.status = ?'
        : 'p.deleted_at IS NULL';
  const params = statusParam !== 'archived' && allowedStatus.has(statusParam) ? [statusParam] : [];

  const sql = `
    SELECT
      p.name, p.slug, p.sku, p.status,
      b.name AS brand,
      COALESCE(gp.name, '') AS department,
      COALESCE(c.name, '') AS category,
      COALESCE(sc.name, '') AS subcategory,
      p.primary_image, p.short_description,
      p.global_active, p.global_market_scope, p.global_affiliate_url,
      p.india_active, p.india_affiliate_url,
      p.us_affiliate_url, p.click_count
    FROM products p
    LEFT JOIN brands b ON p.brand_id = b.id
    LEFT JOIN categories c ON p.category_id = c.id
    LEFT JOIN categories gp ON c.parent_id = gp.id
    LEFT JOIN categories sc ON p.subcategory_id = sc.id
    WHERE ${where}
    ORDER BY p.created_at DESC, p.id ASC
  `;

  const encoder = new TextEncoder();
  const stmt = db.prepare(sql);

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      try {
        controller.enqueue(encoder.encode(`${CSV_HEADERS.join(',')}\n`));
        let batch: string[] = [];
        const runner = stmt as { iterate?: (...args: unknown[]) => IterableIterator<Record<string, unknown>>; all: (...args: unknown[]) => Record<string, unknown>[] };
        const rowsIter = typeof runner.iterate === 'function' ? runner.iterate(...params) : runner.all(...params);
        for (const row of rowsIter) {
          batch.push(CSV_HEADERS.map((col) => escapeCsvCell(row[col])).join(','));
          if (batch.length >= 500) {
            controller.enqueue(encoder.encode(`${batch.join('\n')}\n`));
            batch = [];
          }
        }
        if (batch.length > 0) {
          controller.enqueue(encoder.encode(`${batch.join('\n')}\n`));
        }
        controller.close();
      } catch (err) {
        controller.error(err);
      }
    },
  });

  return new NextResponse(stream, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="products-export.csv"',
      'Cache-Control': 'no-store',
    },
  });
}
