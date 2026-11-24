/**
 * DOCUMENT TITLES — every public page names itself (owner-visible defect,
 * 2026-11-22).
 *
 * Measured on a running build before this guard existed:
 *
 *   /            -> Alaya Insider — Better Products. Better Choices.
 *   /products    -> Alaya Insider — Better Products. Better Choices.   ← duplicate
 *   /categories  -> Categories — Alaya Insider
 *
 * `/products` passed its title ONLY to `ogMeta(...)`, which writes
 * `openGraph.title` — a share-card field, not the document. The catalogue page
 * therefore competed with the front page for one headline in search results.
 *
 * The guard is source-level because importing these pages pulls the whole DB
 * boot chain into jest (schema.ts → init.ts), which is not a dependency worth
 * taking on for a metadata assertion. The rule is the defect itself: the file
 * must carry a `title:` BEFORE it hands one to ogMeta.
 *
 * The homepage is exempt on purpose — its title comes from the root layout,
 * and `ogMeta({ path: '/' })` mirrors that same name.
 */
import fs from 'fs';
import path from 'path';

const readSrc = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');

const STATIC_PAGES = [
  'src/app/(public)/products/page.tsx',
  'src/app/(public)/categories/page.tsx',
  'src/app/(public)/brands/page.tsx',
  'src/app/(public)/collections/(index)/page.tsx',
  'src/app/(public)/journal/(index)/page.tsx',
  'src/app/(public)/compare/page.tsx',
  'src/app/(public)/about/page.tsx',
  'src/app/(public)/saved/page.tsx',
  'src/app/(public)/search/page.tsx',
  'src/app/(public)/contact/layout.tsx',
  'src/app/(public)/search/layout.tsx',
];

describe('public pages name themselves in the document', () => {
  test.each(STATIC_PAGES)('%s sets a document title, not only an og:title', (file) => {
    const src = readSrc(file);
    const ogAt = src.indexOf('ogMeta(');
    expect(ogAt).toBeGreaterThan(-1); // the file does use the shared helper
    const beforeOg = src.slice(0, ogAt);
    expect(beforeOg).toMatch(/title:\s*['"`]/);
  });

  test('the catalogue title differs from the homepage title', () => {
    const products = readSrc('src/app/(public)/products/page.tsx');
    const m = products.match(/title:\s*'([^']+)'/);
    expect(m).not.toBeNull();
    expect(m![1]).not.toBe('Alaya Insider — Better Products. Better Choices.');
    expect(m![1]).toContain('Products');
  });
});
