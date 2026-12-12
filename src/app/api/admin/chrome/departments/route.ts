import { NextRequest, NextResponse } from 'next/server';
import { v4 as uuid } from 'uuid';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { getDepartmentsWithVisibility } from '@/lib/category-promotion';
import { invalidateContent } from '@/lib/revalidate';

/**
 * JOB B (owner, 2026-11-20): the per-department navigation switch.
 *
 * `show_in_nav` lives on the category row (default 1, so every published
 * department is visible). The storefront reads it in getNavDepartments();
 * this route is the only writer, and it is admin-only.
 */

export async function GET() {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  return NextResponse.json(
    { departments: getDepartmentsWithVisibility() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

export async function PUT(req: NextRequest) {
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.settings)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  ensureDbReady();

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json(
      { error: 'Request body must be valid JSON: { departments: [{ slug, show_in_nav }] }' },
      { status: 400 },
    );
  }

  const rows = payload?.departments;
  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json(
      { error: 'Body must be { "departments": [{ slug, show_in_nav }, …] } with at least one department' },
      { status: 400 },
    );
  }

  const db = getDb();
  const roots = db
    .prepare('SELECT slug, show_in_nav FROM categories WHERE parent_id IS NULL')
    .all() as Array<{ slug: string; show_in_nav: number }>;
  const known = new Map(roots.map((r) => [r.slug, r.show_in_nav === 0 ? 0 : 1]));

  const updates: Array<{ slug: string; show_in_nav: number }> = [];
  for (let i = 0; i < rows.length; i++) {
    const row: any = rows[i];
    if (!row || typeof row.slug !== 'string' || row.slug.trim() === '') {
      return NextResponse.json({ error: `departments[${i}]: slug is required` }, { status: 400 });
    }
    if (!known.has(row.slug)) {
      return NextResponse.json(
        { error: `departments[${i}]: "${row.slug}" is not a department (parentless category)` },
        { status: 400 },
      );
    }
    const value = row.show_in_nav === true || row.show_in_nav === 1 || row.show_in_nav === '1' ? 1 : 0;
    updates.push({ slug: row.slug, show_in_nav: value });
  }

  try {
    const stmt = db.prepare('UPDATE categories SET show_in_nav = ?, updated_at = datetime(\'now\') WHERE slug = ?');
    const changed: string[] = [];
    const apply = db.transaction((list: Array<{ slug: string; show_in_nav: number }>) => {
      for (const row of list) {
        const before = known.get(row.slug);
        stmt.run(row.show_in_nav, row.slug);
        if (before !== row.show_in_nav) {
          changed.push(`${row.slug} ${row.show_in_nav ? 'shown' : 'hidden'}`);
        }
      }
    });
    apply(updates);

    db.prepare(
      'INSERT INTO activity_logs (id, user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      uuid(),
      user.id,
      'updated',
      'chrome_departments',
      'nav',
      changed.length > 0 ? `Department nav visibility: ${changed.join(', ')}` : 'Department nav visibility saved (no change)',
    );

    invalidateContent('navigation');
    return NextResponse.json(
      { success: true, departments: getDepartmentsWithVisibility() },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e: any) {
    console.error('Department nav update error:', e);
    return NextResponse.json({ error: 'Failed to save department visibility' }, { status: 500 });
  }
}
