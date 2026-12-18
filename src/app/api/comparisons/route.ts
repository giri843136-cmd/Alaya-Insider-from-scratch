import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import slugify from 'slugify';
import { invalidateContent } from '@/lib/revalidate';

/**
 * Public allow-list for comparison rows (owner-mandated, 2026-09-19).
 *
 * The list previously did `SELECT *` and spread every column, exposing
 * id, status, product_ids, created_at and updated_at to anonymous callers.
 * The projection is now explicit: anything not listed below never leaves
 * the server unauthenticated (full rows are served by the session-gated
 * /api/admin/comparisons). Same allow-list pattern as src/lib/public-product.ts.
 */
const PUBLIC_COMPARISON_COLUMNS = [
  'title',
  'slug',
  'description',
  'comparison_fields',
  'seo_title',
  'seo_description',
];

export async function GET() {
  ensureDbReady();
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT ${PUBLIC_COMPARISON_COLUMNS.join(', ')} FROM comparisons WHERE status = 'published' ORDER BY created_at DESC`,
    )
    .all() as any[];
  return NextResponse.json({
    comparisons: rows.map((c) => ({
      ...c,
      comparison_fields: JSON.parse(c.comparison_fields || '[]'),
    })),
  });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.collections || user.permissions.products)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  let data: any;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (!data?.title || typeof data.title !== 'string' || !data.title.trim()) {
    return NextResponse.json({ error: 'Comparison title is required' }, { status: 400 });
  }
  const db = getDb();
  const id = uuid();
  const slug = data.slug || slugify(data.title.trim(), { lower: true, strict: true });

  db.prepare(`INSERT INTO comparisons (id, title, slug, description, product_ids, comparison_fields, status, seo_title, seo_description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, data.title, slug, data.description||'', JSON.stringify(data.product_ids||[]),
      JSON.stringify(data.comparison_fields||[]), data.status||'draft', data.seo_title||'', data.seo_description||'');

  invalidateContent('comparison');
  return NextResponse.json({ id, slug }, { status: 201 });
}
