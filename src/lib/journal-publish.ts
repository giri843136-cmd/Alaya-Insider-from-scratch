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
      id, title, slug, subtitle, featured_image, category_id, content, excerpt,
      reading_time, status, is_featured, seo_title, seo_description, canonical_url,
      tags, related_products, related_articles, published_at, created_at, updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))
  `);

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

    insert.run(
      uuid(),
      seed.title,
      seed.slug,
      seed.subtitle,
      '',
      catId,
      seed.content,
      seed.excerpt,
      seed.reading_time,
      seed.status,
      seed.is_featured,
      seed.title,
      seed.excerpt,
      '',
      '[]',
      '[]',
      '[]',
      seed.status === 'published' ? new Date().toISOString().slice(0, 19).replace('T', ' ') : null,
    );
    report.inserted.push(seed.slug);
  }

  return report;
}
