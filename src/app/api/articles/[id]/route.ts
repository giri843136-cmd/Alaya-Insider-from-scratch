import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { validateArticleClaims } from '@/lib/seo';
import { scanStoredClaims } from '@/lib/claim-flag';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const { id } = await params;
  const db = getDb();

  // WAVE 0.5b: this handler returns the COMPLETE article row (drafts included,
  // match by id OR slug) — that is the admin editor's load path, not a public
  // endpoint. Public readers use the /journal/[slug] server component, which
  // enforces published-only itself. The gate sits BEFORE the lookup so
  // unauthenticated callers cannot use 404-vs-200 as an existence oracle.
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.articles)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const article = db.prepare(`
    SELECT a.*, ac.name as category_name, ac.slug as category_slug,
           u.first_name || ' ' || u.last_name as author_name
    FROM articles a
    LEFT JOIN article_categories ac ON a.category_id = ac.id
    LEFT JOIN users u ON a.author_id = u.id
    WHERE (a.id = ? OR a.slug = ?) AND a.deleted_at IS NULL
  `).get(id, id) as any;

  if (!article) return NextResponse.json({ error: 'Not found' }, { status: 404 });

  return NextResponse.json({
    article: {
      ...article,
      tags: JSON.parse(article.tags || '[]'),
      related_products: JSON.parse(article.related_products || '[]'),
      related_articles: JSON.parse(article.related_articles || '[]'),
    }
  });
}

import { validateArticleReferences } from '@/lib/article-product-references';
import { invalidateSearchIndex } from '@/lib/search-index';
import { invalidateContent } from '@/lib/revalidate';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.articles)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;

  // P3 (owner ruling 2026-09-22): unknown id is a named 404 BEFORE any write
  // (pre-fix: an id-missed UPDATE reported success as a silent no-op).
  const db = getDb();
  const existing = db.prepare('SELECT id, slug FROM articles WHERE id = ? AND deleted_at IS NULL').get(id) as any;
  if (!existing) return NextResponse.json({ error: 'Article not found' }, { status: 404 });

  // P3: wrong-shape input is a CLIENT error — a partial body missing the
  // whole-row UPDATE's NOT NULL columns must be 400 naming them, never a
  // caught 500 (pre-fix: partial body -> 500 from a NOT NULL bind).
  let data: any;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return NextResponse.json({ error: 'Request body must be a JSON object of article fields' }, { status: 400 });
  }
  const missing: string[] = [];
  if (!data.title || !String(data.title).trim()) missing.push('title');
  if (!data.slug || !String(data.slug).trim()) missing.push('slug');
  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Article ${missing.join(' and ')} ${missing.length === 1 ? 'is' : 'are'} required — this endpoint saves the full article row`, field_errors: Object.fromEntries(missing.map(m => [m, `${m} is required`])) },
      { status: 400 },
    );
  }

  // P9 (owner ruling 2026-09-23): PUBLISH-TIME enforcement is the PRIMARY
  // control (the render-time guard is the second net). A publish that cannot
  // resolve every [product:slug] marker / related product / existing
  // /product/ link to a LIVE row is refused here, naming the slug(s), so the
  // author fixes the mistake where it was made. Drafts pass freely.
  if ((data.status || 'draft') === 'published') {
    // UNIT P2: the CLAIM gate runs FIRST (highest-visibility string), then
    // the P9 reference check. Drafts pass freely.
    const claims = validateArticleClaims(data);
    if (!claims.ok) {
      return NextResponse.json({ error: claims.error }, { status: 422 });
    }
    const check = validateArticleReferences(data.content || '', data.related_products || []);
    if (!check.ok) {
      return NextResponse.json({ error: check.error }, { status: 422 });
    }
  }

  db.prepare(`
    UPDATE articles SET title=?, slug=?, subtitle=?, featured_image=?, category_id=?,
      content=?, excerpt=?, reading_time=?, status=?, is_featured=?,
      seo_title=?, seo_description=?, tags=?, related_products=?, related_articles=?,
      test_period=?, test_method=?, reviewer_name=?, reviewer_date=?, verdict=?,
      updated_at=datetime('now'),
      published_at = CASE WHEN ? = 'published' AND published_at IS NULL THEN datetime('now') ELSE published_at END
    WHERE id=?
  `).run(data.title, data.slug, data.subtitle||'', data.featured_image||'',
    data.category_id||null, data.content||'', data.excerpt||'',
    data.reading_time||0, data.status||'draft', data.is_featured?1:0,
    data.seo_title||'', data.seo_description||'',
    JSON.stringify(data.tags||[]), JSON.stringify(data.related_products||[]),
    JSON.stringify(data.related_articles||[]),
    data.test_period||'', data.test_method||'', data.reviewer_name||'',
    data.reviewer_date||'', data.verdict||'',
    data.status||'draft', id);

  // UNIT AC3 (V3c, owner ruling 2026-09-28): the SOFT-FLAG scan on stored
  // article text — answered (200 + claimFlags), never blocked, never rewritten.
  const claimFlags = scanStoredClaims(data, { kind: 'article' });
  // 2026-11-26: the autocomplete snapshot must not outlive a catalogue write.
  invalidateSearchIndex();
  invalidateContent('article');
  return NextResponse.json({ success: true, claimFlags });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.articles)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await params;
  getDb().prepare("UPDATE articles SET deleted_at = datetime('now') WHERE id = ?").run(id);
  // 2026-11-26: the autocomplete snapshot must not outlive a catalogue write.
  invalidateSearchIndex();
  invalidateContent('article');
  return NextResponse.json({ success: true });
}
