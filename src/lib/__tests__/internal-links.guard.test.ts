/**
 * INTERNAL LINKS — every hard-coded link must land on a route that exists.
 *
 * A dead "Browse all" link is the quietest failure the site can have: no error,
 * no log line, no test failure — just a visitor who taps a link and gets the 404
 * page. This walks the components and public pages, collects every literal
 * `href="/…"`, and resolves it against the real `src/app` route tree.
 *
 * Templates (`/category/${slug}`) are skipped: their value is decided by data,
 * and the data-level checks belong to the taxonomy guards. What this catches is
 * the hand-typed link to a route that was renamed or never existed — including a
 * bare `/category` when only `/category/[...slug]` exists, which is exactly the
 * shape a "see everything" link tends to take.
 *
 * Measured at introduction (2026-11-19): 43 literals, 0 dead — the sweep found
 * nothing, so this test exists to keep it that way rather than to fix a bug.
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const APP = path.join(ROOT, 'src', 'app');

type Tree = { exact: Set<string>; prefixes: string[]; singleSegment: boolean; pageSlugs: Set<string> };

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      // API routes are not visitor-facing links; skip them wholesale.
      if (entry.name === 'api') continue;
      walk(full, out);
    } else if (entry.name === 'page.tsx') out.push(full);
    else if (entry.name === 'route.ts') {
      // A self-contained HTML document can have a GET handler instead of a
      // React page. Exclude data endpoints and handlers for other methods.
      const handler = fs.readFileSync(full, 'utf8');
      if (/\bexport\s+(?:async\s+)?function\s+GET\s*\(/.test(handler) &&
          /['"]content-type['"]\s*:\s*['"]text\/html\b/i.test(handler)) out.push(full);
    }
  }
  return out;
}

/**
 * Single-segment paths are served by the root `[slug]` page ONLY when a page row
 * exists. A static check cannot read production rows, so it reads the slugs the
 * application itself seeds — which is the set an operator can extend in the
 * panel. Anything else at one segment is a dead link.
 */
function seededPageSlugs(): Set<string> {
  const schema = fs.readFileSync(path.join(ROOT, 'src', 'lib', 'schema.ts'), 'utf8');
  const block = schema.slice(schema.indexOf('seedPages'));
  const slugs = new Set<string>();
  for (const match of block.slice(0, 60_000).matchAll(/slug:\s*'([a-z0-9-]+)'/g)) slugs.add(match[1]);
  return slugs;
}

function routeTree(): Tree {
  const exact = new Set<string>();
  const prefixes: string[] = [];
  let singleSegment = false;
  for (const file of walk(APP)) {
    const relative = path.relative(APP, path.dirname(file));
    const segments = relative
      .split(path.sep)
      .filter((segment) => segment && !(segment.startsWith('(') && segment.endsWith(')')));
    const route = `/${segments.join('/')}`.replace(/\/$/, '') || '/';
    const catchAll = segments.findIndex((segment) => segment.startsWith('[...'));
    if (catchAll !== -1) {
      // Everything under this prefix is served by the catch-all page.
      prefixes.push(`/${segments.slice(0, catchAll).join('/')}`);
    } else if (!segments.some((segment) => segment.startsWith('['))) {
      exact.add(route);
    } else if (segments.length === 1 && /^\[\w+\]$/.test(segments[0])) {
      // A root-level `[slug]` page (editorial pages live here) serves any
      // single-segment path whose slug exists in the database.
      singleSegment = true;
    }
  }
  return { exact, prefixes, singleSegment, pageSlugs: seededPageSlugs() };
}

function sources(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') continue;
      sources(full, out);
    } else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

function literalHrefs(): { href: string; where: string }[] {
  const found: { href: string; where: string }[] = [];
  for (const file of [...sources(path.join(ROOT, 'src', 'components')), ...sources(path.join(APP))]) {
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split('\n');
    lines.forEach((line, index) => {
      for (const match of line.matchAll(/href=(?:"([^"]*)"|\{\s*'([^']*)'\s*\}|\{\s*"([^"]*)"\s*\})/g)) {
        const href = match[1] ?? match[2] ?? match[3] ?? '';
        if (!href.startsWith('/')) continue; // external, mailto:, tel:, #
        if (href.includes('${')) continue; // template — decided by data
        found.push({ href, where: `${path.relative(ROOT, file)}:${index + 1}` });
      }
    });
  }
  return found;
}

describe('internal links resolve', () => {
  const tree = routeTree();
  const links = literalHrefs();

  it('finds a meaningful number of literal links (a broken walker fails loudly)', () => {
    expect(tree.exact.size).toBeGreaterThan(20);
    expect(links.length).toBeGreaterThan(20);
  });

  it('every literal link lands on a page that exists', () => {
    const dead = links
      .filter(({ href }) => {
        const bare = href.split('?')[0].split('#')[0].replace(/\/+$/, '') || '/';
        // API routes answer on their own; static files are served by path.
        if (bare.startsWith('/api/')) return false;
        const asset = path.join(ROOT, 'public', bare);
        const appAsset = path.join(APP, bare.replace(/^\//, ''));
        if (fs.existsSync(asset) || fs.existsSync(appAsset)) return false;
        if (tree.exact.has(bare)) return false;
        // One segment: valid only if it is a seeded editorial page slug.
        const segments = bare.split('/').filter(Boolean);
        if (tree.singleSegment && segments.length === 1 && tree.pageSlugs.has(segments[0])) return false;
        // A link deeper than a catch-all prefix is served by that page.
        if (tree.prefixes.some((prefix) => bare === prefix || bare.startsWith(`${prefix}/`))) return false;
        return true;
      })
      .map(({ href, where }) => `${href}  (${where})`);

    expect(dead).toEqual([]);
  });

  it('no link points at a bare segment that only exists as a catch-all', () => {
    // `/category` alone is the classic shape: the route is /category/[...slug],
    // so /category itself is a 404 unless a redirect is configured.
    const bare = links.filter(({ href }) => href.replace(/\/+$/, '') === '/category');
    expect(bare.map(({ where }) => where)).toEqual([]);
  });

  it('the 404 and error pages offer a way back into the catalogue', () => {
    for (const file of ['src/app/not-found.tsx', 'src/app/error.tsx']) {
      const text = fs.readFileSync(path.join(ROOT, file), 'utf8');
      expect(`${file}: ${/href="\/(products|categories|)"/.test(text) || text.includes("href={'/'}")}`).toBe(
        `${file}: true`,
      );
    }
  });
});
