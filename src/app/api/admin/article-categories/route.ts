import { NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';

export async function GET() {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.articles)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const categories = getDb()
    .prepare('SELECT id, name, slug FROM article_categories ORDER BY name ASC')
    .all();

  return NextResponse.json({ categories });
}

async function guard() {
  ensureDbReady();
  const user = await getAuthUser();
  return user && (user.permissions.all || user.permissions.articles) ? user : null;
}
const slugify = (v: string) => v.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export async function POST(req: Request) {
  if (!(await guard())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const name = String(body.name || '').trim();
  if (!name) return NextResponse.json({ error: 'A name is required' }, { status: 400 });
  const slug = slugify(name);
  const db = getDb();
  if (db.prepare('SELECT id FROM article_categories WHERE slug = ?').get(slug)) {
    return NextResponse.json({ error: `A category with slug "${slug}" already exists` }, { status: 409 });
  }
  const id = crypto.randomUUID();
  db.prepare('INSERT INTO article_categories (id, name, slug) VALUES (?, ?, ?)').run(id, name, slug);
  return NextResponse.json({ category: { id, name, slug } }, { status: 201 });
}

export async function PATCH(req: Request) {
  if (!(await guard())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const id = String(body.id || '');
  const name = String(body.name || '').trim();
  if (!id || !name) return NextResponse.json({ error: 'id and name are required' }, { status: 400 });
  const slug = slugify(name);
  const db = getDb();
  const clash = db.prepare('SELECT id FROM article_categories WHERE slug = ? AND id != ?').get(slug, id);
  if (clash) return NextResponse.json({ error: `Another category already uses "${slug}"` }, { status: 409 });
  db.prepare('UPDATE article_categories SET name = ?, slug = ? WHERE id = ?').run(name, slug, id);
  return NextResponse.json({ category: { id, name, slug } });
}

export async function DELETE(req: Request) {
  if (!(await guard())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const url = new URL(req.url);
  const id = url.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ error: 'id is required' }, { status: 400 });
  const db = getDb();
  const inUse = db.prepare('SELECT COUNT(*) AS n FROM articles WHERE category_id = ?').get(id) as { n: number };
  if (inUse.n > 0) return NextResponse.json({ error: 'Category still has articles — move or delete them first' }, { status: 409 });
  db.prepare('DELETE FROM article_categories WHERE id = ?').run(id);
  invalidateContent('article');
  return NextResponse.json({ ok: true });
}
