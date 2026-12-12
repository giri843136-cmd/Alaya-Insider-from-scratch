import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { invalidateContent } from '@/lib/revalidate';

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const { slug } = await params;
  const page = getDb().prepare('SELECT * FROM pages WHERE slug = ?').get(slug);
  if (!page) return NextResponse.json({ error: 'Page not found' }, { status: 404 });
  return NextResponse.json({ page });
}

const EDITABLE_PAGE_SLUGS = new Set([
  'affiliate-disclosure',
  'privacy-policy',
  'terms',
  'cookie-policy',
]);

export async function PUT(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.articles || user.permissions.settings)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { slug } = await params;
  if (!EDITABLE_PAGE_SLUGS.has(slug)) {
    return NextResponse.json({ error: 'Page not found' }, { status: 404 });
  }

  let data: unknown;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return NextResponse.json({ error: 'Request body must be an object' }, { status: 400 });
  }

  const body = data as Record<string, unknown>;
  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const content = typeof body.content === 'string' ? body.content : null;
  const seoTitle = typeof body.seo_title === 'string' ? body.seo_title.trim() : '';
  const seoDescription = typeof body.seo_description === 'string' ? body.seo_description.trim() : '';

  if (!title || title.length > 200) {
    return NextResponse.json({ error: 'Title is required and must be 200 characters or fewer' }, { status: 400 });
  }
  if (content === null || content.length > 1_000_000) {
    return NextResponse.json({ error: 'Content is required and must be 1,000,000 characters or fewer' }, { status: 400 });
  }
  if (seoTitle.length > 300 || seoDescription.length > 500) {
    return NextResponse.json({ error: 'SEO title or description is too long' }, { status: 400 });
  }

  const result = getDb().prepare(
    "UPDATE pages SET title=?, content=?, seo_title=?, seo_description=?, updated_at=datetime('now') WHERE slug=?"
  ).run(title, content, seoTitle, seoDescription, slug);
  if (!result.changes) return NextResponse.json({ error: 'Page not found' }, { status: 404 });

  // Legal pages are served by the catch-all at `/<slug>`, not `/p/<slug>`.
  invalidateContent('page', { slug: `/${slug}` });
  return NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
}
