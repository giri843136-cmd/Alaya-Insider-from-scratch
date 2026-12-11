/**
 * GUARD — every content-mutating route tells the caches to stand down.
 *
 * The owner's complaint on 2026-11-26 was concrete: save a product in the admin
 * panel, walk back to the storefront, and see the old value. Two caches sit
 * between a write and the next visitor — the full-route cache and the client
 * router cache of every open tab — and `invalidateContent()` is the single
 * documented lever that clears both (see src/lib/revalidate.ts).
 *
 * Individual write routes already assert that they call it (admin-save-to-
 * frontend.guard.test.ts does this end-to-end for products). What did not exist
 * is the inventory: nothing noticed a NEW write route shipping without it. That
 * route would ship, work perfectly in the editor, and serve stale content — and
 * the only detector would be the owner noticing again.
 *
 * The rule enforced here: a route that can change published content must
 * invalidate, or be listed in EXEMPT_WRITES with a written reason.
 *
 * "Can change published content" is defined by namespace, not by parsing SQL.
 * SQL parsing was tried and rejected: table names here are frequently built
 * from template literals (`UPDATE ${table} SET …`), and comments mention SQL
 * that never runs, so a regex over statements produces both false passes and
 * false alarms. Namespaces are stable, reviewable, and obvious in a diff —
 * adding `/api/admin/promo-codes` puts it under the rule automatically.
 */
import fs from 'fs';
import path from 'path';

const API_ROOT = path.join(process.cwd(), 'src', 'app', 'api');

/**
 * URL namespaces whose mutating methods change what a visitor can see.
 * `/api/admin` covers the whole editing surface; the rest are the public
 * content APIs the editor posts to.
 */
const CONTENT_NAMESPACES = [
  'admin',
  'affiliate-links',
  'articles',
  'brands',
  'categories',
  'chrome',
  'collections',
  'comparisons',
  'hero',
  'homepage',
  'menus',
  'pages',
  'redirects',
  'seo',
  'site-settings',
] as const;

/**
 * Mutating routes that legitimately do not invalidate public content, each with
 * the reason it does not need to. These operate on files, budgets and backups —
 * no visitor-visible row changes.
 */
const EXEMPT_WRITES: Record<string, string> = {
  '/api/admin/backup': 'writes an offsite backup artefact; no published row changes',
  '/api/admin/catalogue/snapshot':
    'writes a catalogue snapshot file for download/restore; published rows untouched',
  '/api/admin/import-budget':
    'resets or deletes import-quota counters; the catalogue itself is not modified',
  '/api/admin/snapshots':
    'lists and creates database snapshots on disk; published rows untouched',
  '/api/admin/products/link-health':
    'reads and follows affiliate links (pasted or stored) and reports their health; it writes nothing at all',
  '/api/admin/products/purge/preview':
    'counts what a delete would remove — rows, image files, bytes, shared photos; it reads the database and the media folder and writes neither',
  '/api/admin/products/supplier-rank':
    'writes only supplier_signals (what the supplier ranks in its own collections); no product, price, status or published row changes',
  '/api/admin/image-fetch-probe':
    'asks a supplier CDN whether it will serve one image to this host, and reads a few bytes of it; it writes nothing at all',
};

const MUTATING_METHOD = /export\s+(?:async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/g;
const INVALIDATES = /invalidateContent\(|revalidateCatalogue\(/;

type Route = { url: string; file: string; source: string; methods: string[] };

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.name === 'route.ts') out.push(full);
  }
  return out;
}

/** A route's own source, plus the canonical file it re-exports from. */
function resolvedSource(file: string, depth = 0): string {
  const source = fs.readFileSync(file, 'utf8');
  if (depth >= 4) return source;
  const targets = [...source.matchAll(/export\s*\{[^}]*\}\s*from\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  let combined = source;
  for (const target of targets) {
    if (!target.includes('/api/')) continue;
    const relative = target.replace(/^@\//, 'src/');
    for (const candidate of [`${relative}.ts`, `${relative}/route.ts`, relative]) {
      const absolute = path.join(process.cwd(), candidate);
      if (fs.existsSync(absolute) && fs.statSync(absolute).isFile()) {
        combined += `\n${resolvedSource(absolute, depth + 1)}`;
        break;
      }
    }
  }
  return combined;
}

function routes(): Route[] {
  return walk(API_ROOT).map((file) => {
    const url = `/api${file
      .slice(API_ROOT.length)
      .replace(/[/\\]route\.ts$/, '')
      .split(path.sep)
      .join('/')}`;
    const source = resolvedSource(file);
    const methods = [...new Set([...source.matchAll(MUTATING_METHOD)].map((match) => match[1]))];
    return { url, file, source, methods };
  });
}

const CONTENT_ROUTES = routes().filter((route) => {
  const relative = route.url.replace(/^\/api\//, '');
  const inNamespace = CONTENT_NAMESPACES.some(
    (namespace) => relative === namespace || relative.startsWith(`${namespace}/`),
  );
  return inNamespace && route.methods.length > 0;
});

describe('cache invalidation is wired into every content write', () => {
  it('finds the content write routes (a broken walker fails loudly)', () => {
    expect(CONTENT_ROUTES.length).toBeGreaterThanOrEqual(18);
    // Sanity: the two routes an operator touches most are in the inventory.
    const urls = CONTENT_ROUTES.map((route) => route.url);
    expect(urls).toContain('/api/admin/products/[id]');
    expect(urls).toContain('/api/articles/[id]');
  });

  it('every content write route invalidates or carries a written exemption', () => {
    const unwired = CONTENT_ROUTES.filter(
      (route) => !INVALIDATES.test(route.source) && !(route.url in EXEMPT_WRITES),
    ).map((route) => `${route.url} (${route.methods.join(',')})`);

    expect(unwired).toEqual([]);
  });

  it('exemptions are real mutating routes, not stale names', () => {
    const known = new Set(CONTENT_ROUTES.map((route) => route.url));
    const stale = Object.keys(EXEMPT_WRITES).filter((url) => !known.has(url));
    expect(stale).toEqual([]);
  });

  it('every exemption states why it does not touch published content', () => {
    for (const [url, reason] of Object.entries(EXEMPT_WRITES)) {
      expect(`${url}: ${reason.trim().length > 20}`).toBe(`${url}: true`);
    }
  });

  it('an exempt route does not write the catalogue tables it claims to avoid', () => {
    const catalogueWrite =
      /\b(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|UPDATE|DELETE\s+FROM)\s+(?:products|articles|brands|categories|collections|pages|menus|site_settings|hero_slides|homepage_sections)\b/i;
    for (const url of Object.keys(EXEMPT_WRITES)) {
      const route = CONTENT_ROUTES.find((candidate) => candidate.url === url);
      expect(`${url}: ${catalogueWrite.test(route?.source ?? '')}`).toBe(`${url}: false`);
    }
  });

  it('invalidation stays in one place rather than being re-derived per route', () => {
    // Every call must go through the shared helper; a bespoke revalidatePath
    // call in a route is how the two caches drift apart again.
    const bespoke = routes()
      .filter((route) => /revalidatePath\(/.test(route.source) && !route.source.includes("from '@/lib/revalidate'"))
      .map((route) => route.url);
    expect(bespoke).toEqual([]);
  });
});
