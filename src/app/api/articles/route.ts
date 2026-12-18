import { NextRequest, NextResponse } from 'next/server';
import { ensureDbReady } from '@/lib/init';
import getDb from '@/lib/db';
import { getAuthUser } from '@/lib/auth';
import { v4 as uuid } from 'uuid';
import slugify from 'slugify';
import { validateArticleReferences } from '@/lib/article-product-references';
import { validateArticleClaims } from '@/lib/seo';
import { scanStoredClaims } from '@/lib/claim-flag';
import { invalidateContent } from '@/lib/revalidate';
import { clampInt } from '@/lib/query-int';

export async function GET(req: NextRequest) {
  ensureDbReady();
  const db = getDb();
  const url = new URL(req.url);
  const page = clampInt(url.searchParams.get('page'), 1, 1, 100000);
  // A non-numeric ?limit used to make this NaN, and `LIMIT NaN` makes SQLite
  // return ONE row — so a typo in a caller's query string looked like an empty
  // blog. A negative value reached SQL as `LIMIT -5` (meaning "no limit"), i.e.
  // the opposite of what was asked. Clamped to a real number in 1..50.
  const limit = clampInt(url.searchParams.get('limit'), 20, 1, 50);
  const offset = (page - 1) * limit;
  const status = url.searchParams.get('status') || '';
  const category = url.searchParams.get('category') || '';
  const featured = url.searchParams.get('featured');
  const isAdmin = url.searchParams.get('admin') === 'true';

  // WAVE 0.5b: ?admin=true switches on draft/in_review/ready rows and status
  // filtering — that is admin-only data. Fail CLOSED (401), never silently
  // downgrade to the public shape.
  if (isAdmin) {
    const user = await getAuthUser();
    if (!user || !(user.permissions.all || user.permissions.articles)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let where = ['a.deleted_at IS NULL'];
  const params: any[] = [];

  if (!isAdmin) {
    where.push("a.status = 'published'");
  } else if (status) {
    where.push('a.status = ?');
    params.push(status);
  }

  if (category) {
    where.push('ac.slug = ?');
    params.push(category);
  }

  if (featured === 'true') {
    where.push('a.is_featured = 1');
  }

  const whereClause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const total = (db.prepare(`
    SELECT COUNT(*) as cnt FROM articles a
    LEFT JOIN article_categories ac ON a.category_id = ac.id
    ${whereClause}
  `).get(...params) as any).cnt;

  const articles = db.prepare(`
    SELECT a.*, ac.name as category_name, ac.slug as category_slug,
           u.first_name || ' ' || u.last_name as author_name
    FROM articles a
    LEFT JOIN article_categories ac ON a.category_id = ac.id
    LEFT JOIN users u ON a.author_id = u.id
    ${whereClause}
    ORDER BY a.created_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset);

  return NextResponse.json({
    articles,
    pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
  });
}

export async function POST(req: NextRequest) {
  ensureDbReady();
  const user = await getAuthUser();
  if (!user || !(user.permissions.all || user.permissions.articles)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  let data: any;
  try {
    data = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }
  if (!data?.title || typeof data.title !== 'string' || !data.title.trim()) {
    return NextResponse.json({ error: 'Article title is required' }, { status: 400 });
  }
  const db = getDb();
  const id = uuid();
  const slug = data.slug || slugify(data.title.trim(), { lower: true, strict: true });

  // P9 (owner ruling 2026-09-23): PUBLISH-TIME enforcement is the PRIMARY
  // control. An article published with product references that do not resolve
  // to live rows — or with no product references at all — is refused here,
  // naming the slug(s), so the author fixes it where the mistake was made.
  // Drafts pass freely; the gate only bites on publish.
  if ((data.status || 'draft') === 'published') {
    // UNIT P2 (owner ruling 2026-09-26): the CLAIM gate runs FIRST — the
    // claim sentence is the highest-visibility string on the page, so the
    // author meets that refusal before the reference check.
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
    INSERT INTO articles (id, title, slug, subtitle, featured_image, category_id, author_id,
      content, excerpt, reading_time, status, is_featured, seo_title, seo_description,
      tags, related_products, related_articles, published_at,
      test_period, test_method, reviewer_name, reviewer_date, verdict)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, data.title, slug, data.subtitle || '', data.featured_image || '',
    data.category_id || null, user.id, data.content || '', data.excerpt || '',
    data.reading_time || 0, data.status || 'draft', data.is_featured ? 1 : 0,
    data.seo_title || '', data.seo_description || '',
    JSON.stringify(data.tags || []), JSON.stringify(data.related_products || []),
    JSON.stringify(data.related_articles || []),
    data.status === 'published' ? new Date().toISOString() : null,
    data.test_period || '', data.test_method || '', data.reviewer_name || '',
    data.reviewer_date || '', data.verdict || '');

  // UNIT AC3 (V3c, owner ruling 2026-09-28): the SOFT-FLAG scan on stored
  // article text — answered (201 + claimFlags), never blocked, never rewritten.
  const claimFlags = scanStoredClaims(data, { kind: 'article' });
  invalidateContent('article');
  return NextResponse.json({ id, slug, claimFlags }, { status: 201 });
}
