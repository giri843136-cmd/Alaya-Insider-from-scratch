/**
 * GUARD — journal guides must not claim an experience we did not have.
 *
 * Alaya has not tested these products. A guide that says "we tested" or "our
 * verdict" without the five basis fields would be inventing authority, and the
 * publish gate (`validateArticleClaims`) is what enforces that. This file proves
 * every seeded guide passes THAT gate rather than a rule invented here — if the
 * gate changes, these guides are re-checked against the real one.
 */
import { JOURNAL_SEEDS } from '@/lib/journal-seed';
import { validateArticleClaims } from '@/lib/seo';
import fs from 'fs';
import path from 'path';

describe('journal seeds', () => {
  it('every guide passes the real claim gate', () => {
    for (const article of JOURNAL_SEEDS) {
      const verdict = validateArticleClaims({
        title: article.title,
        excerpt: article.excerpt,
      });
      expect({ slug: article.slug, ok: verdict.ok, error: verdict.error }).toEqual({
        slug: article.slug,
        ok: true,
        error: undefined,
      });
    }
  });

  it('claims no test we did not perform', () => {
    const forbidden = [/we tested/i, /we tried/i, /our verdict/i, /honest review/i, /we measured/i, /hands[- ]on/i];
    for (const article of JOURNAL_SEEDS) {
      const text = `${article.title} ${article.subtitle} ${article.excerpt} ${article.content}`;
      for (const pattern of forbidden) {
        expect({ slug: article.slug, pattern: String(pattern), hit: pattern.test(text) }).toEqual({
          slug: article.slug,
          pattern: String(pattern),
          hit: false,
        });
      }
    }
  });

  it('has unique slugs and every link points at something real', () => {
    const slugs = JOURNAL_SEEDS.map((a) => a.slug);
    expect(new Set(slugs).size).toBe(slugs.length);

    // Collection links must exist as real collections.
    const seed = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'data/seed/catalogue.json'), 'utf8'));
    const collectionSlugs = new Set<string>(seed.collections.map((c: any) => c.slug));
    const knownArticleSlugs = new Set([...slugs, ...seed.articles.map((a: any) => a.slug)]);

    for (const article of JOURNAL_SEEDS) {
      for (const match of article.content.matchAll(/href="\/collections\/([^"]+)"/g)) {
        expect({ slug: article.slug, target: match[1] }).toEqual({
          slug: article.slug,
          target: collectionSlugs.has(match[1]) ? match[1] : `MISSING:${match[1]}`,
        });
      }
      for (const match of article.content.matchAll(/href="\/journal\/([^"]+)"/g)) {
        expect(knownArticleSlugs.has(match[1])).toBe(true);
      }
    }
  });

  it('uses a category the schema actually seeds', () => {
    // article_categories are seeded by NAME and slugged as lower-case-hyphenated
    // (`seedArticleCategories`), so the slugs are derived the same way here rather
    // than hard-coded — a renamed category would fail this instead of silently
    // dropping the article out of the journal's category filter.
    const schema = fs.readFileSync(path.join(process.cwd(), 'src/lib/schema.ts'), 'utf8');
    const seeded = /const cats = \[([^\]]+)\]/.exec(schema);
    expect(seeded).not.toBeNull();
    const names = [...seeded![1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const slugs = new Set(names.map((n) => n.toLowerCase().replace(/\s+/g, '-')));
    for (const article of JOURNAL_SEEDS) {
      expect({ slug: article.slug, category: article.category_slug, known: slugs.has(article.category_slug) }).toEqual({
        slug: article.slug,
        category: article.category_slug,
        known: true,
      });
    }
  });

  it('is long enough to be worth publishing', () => {
    for (const article of JOURNAL_SEEDS) {
      expect({ slug: article.slug, enough: article.content.length > 800 }).toEqual({ slug: article.slug, enough: true });
    }
  });
});
