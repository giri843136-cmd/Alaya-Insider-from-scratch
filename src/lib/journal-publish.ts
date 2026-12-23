/**
 * PUBLISH THE SMART SHOPPING GUIDES.
 *
 * Owner (2026-12-11): "Smart Shopping Guides — practical advice to help you
 * choose well". The journal needs substance, not filler.
 *
 * IDEMPOTENT BY SLUG, AND IT NEVER OVERWRITES THE OWNER.
 * A guide is inserted only if no article with that slug exists at all. Once it is
 * in the database the owner may edit, rewrite or delete it, and this function will
 * not put it back — a seed that resurrects an edited article is worse than no
 * seed. If the owner wants the original back he deletes the row and reboots.
 *
 * IT RUNS THROUGH THE REAL GATE. `validateArticleClaims` is what the publish path
 * uses; if a guide would fail it, the guide is NOT inserted as published. That
 * keeps one definition of what may be said, rather than a second, looser one that
 * only applies to seeds.
 */
import getDb from './db';
import { validateArticleClaims } from './seo';
import { JOURNAL_SEEDS } from './journal-seed';

export type PublishReport = {
  inserted: string[];
  skippedExisting: string[];
  refusedByGate: Array<{ slug: string; error: string }>;
  categoryMissing: string[];
};

function uuid(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `art-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  }
}

export function publishJournalSeeds(): PublishReport {
  const db = getDb();
  const report: PublishReport = { inserted: [], skippedExisting: [], refusedByGate: [], categoryMissing: [] };

  const categoryId = (slug: string): string | null => {
    const row = db.prepare('SELECT id FROM article_categories WHERE slug = ?').get(slug) as { id: string } | undefined;
    return row?.id ?? null;
  };

  const exists = db.prepare('SELECT 1 FROM articles WHERE slug = ?');
  const insert = db.prepare(`
    INSERT INTO articles (
      id, title, slug, subtitle, featured_image, category_id, author_id, content, excerpt,
      reading_time, status, is_featured, seo_title, seo_description, canonical_url,
      tags, related_products, related_articles, published_at, created_at, updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))
  `);
  const firstAuthor = () => {
    try {
    const row = db.prepare(
      `SELECT u.id FROM users u LEFT JOIN roles r ON r.id = u.role_id
       WHERE r.name = 'admin' OR u.role_id IS NULL ORDER BY u.created_at LIMIT 1`,
    ).get() as { id: string } | undefined;
    return row?.id ?? null;
    } catch { return null; }
  };
  // Attach real, live products by keyword so seeded guides ship with a
  // product block and a cover instead of a generated placeholder.
  const resolveProducts = (keywords?: string[]) => {
    if (!keywords?.length) return { slugs: [] as string[], image: '' };
    try { db.prepare('SELECT 1 FROM products LIMIT 1').get(); } catch { return { slugs: [] as string[], image: '' }; }
    const found: { slug: string; primary_image: string }[] = [];
    for (const kw of keywords) {
      const rows = db.prepare(
        `SELECT slug, primary_image FROM products
         WHERE status = 'published' AND deleted_at IS NULL AND primary_image <> ''
           AND (lower(name) LIKE ? OR lower(coalesce(short_description,'')) LIKE ?)
         ORDER BY click_count DESC LIMIT 1`,
      ).all(`%${kw.toLowerCase()}%`, `%${kw.toLowerCase()}%`) as typeof found;
      for (const r of rows) if (!found.some((f) => f.slug === r.slug)) found.push(r);
    }
    return { slugs: found.slice(0, 3).map((f) => f.slug), image: found[0]?.primary_image || '' };
  };

  for (const seed of JOURNAL_SEEDS) {
    if (exists.get(seed.slug)) {
      report.skippedExisting.push(seed.slug);
      continue;
    }

    // THE REAL GATE. A guide that could not be published through the panel must
    // not enter through the back door.
    const verdict = validateArticleClaims({ title: seed.title, excerpt: seed.excerpt });
    if (!verdict.ok) {
      report.refusedByGate.push({ slug: seed.slug, error: verdict.error ?? 'refused' });
      continue;
    }

    const catId = categoryId(seed.category_slug);
    if (!catId) {
      // A missing category is a real fault: the article would drop out of the
      // journal's filters. Reported, not silently inserted uncategorised.
      report.categoryMissing.push(seed.slug);
      continue;
    }

    const resolved = resolveProducts(seed.product_keywords);
    insert.run(
      uuid(),
      seed.title,
      seed.slug,
      seed.subtitle,
      resolved.image,
      catId,
      firstAuthor(),
      seed.content,
      seed.excerpt,
      seed.reading_time,
      seed.status,
      seed.is_featured,
      seed.title,
      seed.excerpt,
      '',
      '[]',
      JSON.stringify(resolved.slugs),
      '[]',
      seed.status === 'published' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
    );
    report.inserted.push(seed.slug);
  }

  // JR-04/JR-13: the three grandfathered legacy articles shipped with no
  // product references and 2024 titles. Backfill references by keyword and
  // drop the stale year from the title (slugs stay stable for inbound links).
  const legacy: Record<string, string[]> = {
    'best-kitchen-essentials-2024': ['knife', 'pan', 'mixer'],
    'aesop-skincare-review': ['cleanser', 'serum', 'moisturizer'],
    'smart-home-products-2024': ['speaker', 'lamp', 'thermostat'],
  };
  for (const [slug, keywords] of Object.entries(legacy)) {
    const row = db.prepare('SELECT title, related_products FROM articles WHERE slug = ?').get(slug) as
      | { title: string; related_products: string }
      | undefined;
    if (!row) continue;
    const hasRefs = (() => { try { return JSON.parse(row.related_products || '[]').length > 0; } catch { return false; } })();
    const title = row.title.replace(/\b2024\b/, '').replace(/\s{2,}/g, ' ').trim();
    if (hasRefs && title === row.title) continue;
    const resolved = hasRefs ? { slugs: [] } : resolveProducts(keywords);
    db.prepare(
      `UPDATE articles SET title = ?, related_products = CASE WHEN ? THEN related_products ELSE ? END, updated_at = datetime('now') WHERE slug = ?`,
    ).run(title, hasRefs ? 1 : 0, JSON.stringify(resolved.slugs), slug);
  }

  return report;
}
